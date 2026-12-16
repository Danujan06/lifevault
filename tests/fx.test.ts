import { beforeEach, describe, expect, it, vi } from "vitest";
import { addSnapshot, FX_HISTORY_LIMIT, parseSampathTime, rateOn, type FxSnapshot } from "@/lib/fx";
import { paidForOthersInPeriod, paidInPeriod } from "@/lib/paid-period";
import { fetchSampath, fxStale, readFx, refreshFx, setManualRates } from "@/server/fx";
import { obligationInput } from "@/server/payments/model";
import { createPaymentsService } from "@/server/payments/service";
import { spendingSummary } from "@/server/spending";
import { MemoryStore } from "@/server/store/memory-store";

const snap = (date: string, usd: [number, number, number], extra: Record<string, [number, number, number]> = {}): FxSnapshot => ({
  date,
  effective: `${date} 09:00`,
  rates: { USD: usd, ...extra },
});

/** Shaped like https://www.sampath.lk/api/exchange-rates */
const feed = (usd = { od: "327.9034", tb: "329.5", ts: "337.5" }) => ({
  success: true,
  description: "O/D BUYING - Encashment of drafts",
  data: [
    { CurrCode: "USD", CurrName: "U.S. Dollar", ODBUY: usd.od, Order: "1", RateType: "EXRT", RateWEF: "Wednesday, December 16 2026, 01:47:07 PM", TTBUY: usd.tb, TTSEL: usd.ts },
    { CurrCode: "GBP", CurrName: "U.K. Pound", ODBUY: "419.0883", RateWEF: "Wednesday, December 16 2026, 01:47:07 PM", TTBUY: "419.9189", TTSEL: "432.8739" },
    { CurrCode: "NZD", CurrName: "New Zealand Dollar", ODBUY: "174.1", RateWEF: "", TTBUY: "175", TTSEL: "180" }, // not a currency the app offers
    { CurrCode: "EUR", CurrName: "Euro", ODBUY: "0", RateWEF: "", TTBUY: "351", TTSEL: "364" }, // not a usable rate
  ],
});
const fakeFetch = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;

describe("exchange rates (pure)", () => {
  it("reads Sampath's effective time as Sri Lanka local time", () => {
    expect(parseSampathTime("Wednesday, December 16 2026, 01:47:07 PM")).toBe("2026-12-16 13:47");
    expect(parseSampathTime("Monday, January 5 2026, 12:05:00 AM")).toBe("2026-01-05 00:05");
    expect(parseSampathTime("Friday, March 6 2026, 12:30:00 PM")).toBe("2026-03-06 12:30");
    expect(parseSampathTime("")).toBe("");
    expect(parseSampathTime("soon")).toBe("");
  });

  it("uses the rate in effect on the day, the oldest one before the history starts, and the chosen column", () => {
    const h = [snap("2026-12-01", [300, 301, 310]), snap("2026-12-10", [320, 321, 330], { GBP: [400, 401, 410] })];
    expect(rateOn(h, "USD", "2026-12-05", "OD_BUY")).toBe(300);
    expect(rateOn(h, "USD", "2026-12-10", "OD_BUY")).toBe(320);
    expect(rateOn(h, "USD", "2026-12-31", "TT_SELL")).toBe(330);
    expect(rateOn(h, "USD", "2026-01-01", "TT_BUY")).toBe(301); // before the history: oldest known
    expect(rateOn(h, "GBP", "2026-12-05", "OD_BUY")).toBe(400); // first quoted later: still used
    expect(rateOn(h, "LKR", "2026-12-05", "OD_BUY")).toBe(1);
    expect(rateOn(h, "AUD", "2026-12-05", "OD_BUY")).toBeNull();
    expect(rateOn([], "USD", "2026-12-05", "OD_BUY")).toBeNull();
  });

  it("keeps one snapshot per change: same rates add nothing, a same-day change replaces, older readings are ignored", () => {
    const a = snap("2026-12-01", [300, 301, 310]);
    let h = addSnapshot([], a);
    expect(addSnapshot(h, { ...snap("2026-12-02", [300, 301, 310]) })).toBe(h); // unchanged (weekend, holiday)
    h = addSnapshot(h, snap("2026-12-02", [305, 306, 315]));
    expect(h.map((s) => s.date)).toEqual(["2026-12-01", "2026-12-02"]);
    h = addSnapshot(h, snap("2026-12-02", [306, 307, 316]));
    expect(h).toHaveLength(2);
    expect(h[1].rates.USD[0]).toBe(306);
    expect(addSnapshot(h, snap("2026-11-30", [1, 2, 3]))).toBe(h);
    let long: FxSnapshot[] = [];
    for (let i = 0; i < FX_HISTORY_LIMIT + 5; i++) long = addSnapshot(long, snap(`2026-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`, [300 + i, 301, 302]));
    expect(long).toHaveLength(FX_HISTORY_LIMIT);
  });
});

describe("Sampath feed", () => {
  it("keeps the app's currencies with usable rates, dated by the bank", async () => {
    const s = await fetchSampath("2026-12-16", fakeFetch(feed()));
    expect(s).toEqual({ date: "2026-12-16", effective: "2026-12-16 13:47", rates: { USD: [327.9034, 329.5, 337.5], GBP: [419.0883, 419.9189, 432.8739] } });
  });

  it("refuses an error, an odd shape, or a feed without USD", async () => {
    await expect(fetchSampath("2026-12-16", fakeFetch({}, 504))).rejects.toThrow("Sampath answered 504");
    await expect(fetchSampath("2026-12-16", fakeFetch({ success: false }))).rejects.toThrow("unexpected shape");
    await expect(fetchSampath("2026-12-16", fakeFetch({ success: true, data: [] }))).rejects.toThrow("didn't include USD");
    const challenge = vi.fn(async () => new Response("<html><script>…</script></html>", { status: 200, headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    await expect(fetchSampath("2026-12-16", challenge)).rejects.toThrow("browser check");
  });

  describe("refresh", () => {
    beforeEach(async () => {
      const store = new MemoryStore();
      await store.ensureSchema();
      Object.assign(globalThis, { __lvStore: store, __lvStoreReady: Promise.resolve() });
    });

    it("saves the rates, then leaves them alone while fresh unless forced", async () => {
      const f = fakeFetch(feed());
      const s = await refreshFx("2026-12-16", { fetchImpl: f });
      expect(s.lastError).toBe("");
      expect(s.history).toHaveLength(1);
      expect((await readFx()).history[0].rates.USD[0]).toBe(327.9034);
      expect(fxStale(s)).toBe(false);
      await refreshFx("2026-12-16", { fetchImpl: f });
      expect(f).toHaveBeenCalledTimes(1);
      await refreshFx("2026-12-16", { fetchImpl: fakeFetch(feed({ od: "330", tb: "331", ts: "340" })), force: true });
      expect((await readFx()).history.map((h) => h.rates.USD[0])).toEqual([330]); // same day: replaced
    });

    it("a failure is recorded and the last rates stay in use; retried after a while, not on every load", async () => {
      await refreshFx("2026-12-16", { fetchImpl: fakeFetch(feed()) });
      const s = await refreshFx("2026-12-16", { fetchImpl: fakeFetch({}, 504), force: true });
      expect(s.lastError).toBe("Sampath answered 504");
      expect(s.history).toHaveLength(1);
      const now = Date.parse(s.attemptedAt);
      const stale = { ...s, checkedAt: new Date(now - 4 * 3600_000).toISOString() };
      expect(fxStale(stale, now + 60_000)).toBe(false); // just failed: wait
      expect(fxStale(stale, now + 31 * 60_000)).toBe(true);
    });

    it("Refresh now asks the bank even while a plain refresh is running", async () => {
      const f = fakeFetch(feed());
      await refreshFx("2026-12-16", { fetchImpl: f });
      const plain = refreshFx("2026-12-16", { fetchImpl: f }); // fresh: won't fetch
      const forced = refreshFx("2026-12-16", { fetchImpl: f, force: true });
      await Promise.all([plain, forced]);
      expect(f).toHaveBeenCalledTimes(2);
    });

    it("rates typed in by hand apply from today, keep the other currencies, and give way to the bank's", async () => {
      await refreshFx("2026-12-15", { fetchImpl: fakeFetch(feed()) }); // the feed says 16 Dec
      const s = await setManualRates("2026-12-17", "USD", [333, 334, 340]);
      expect(s.history.at(-1)).toEqual({ date: "2026-12-17", effective: "", manual: true, rates: { USD: [333, 334, 340], GBP: [419.0883, 419.9189, 432.8739] } });
      expect(rateOn(s.history, "USD", "2026-12-16", "OD_BUY")).toBe(327.9034);
      expect(rateOn(s.history, "USD", "2026-12-17", "OD_BUY")).toBe(333);
      await expect(setManualRates("2026-12-10", "USD", [1, 1, 1])).rejects.toThrow("already apply"); // before the newest rates
      expect((await readFx()).history).toHaveLength(2);
    });
  });
});

describe("spending in LKR, without what you pay for others", () => {
  let store: MemoryStore;
  beforeEach(async () => {
    store = new MemoryStore();
    await store.ensureSchema();
  });

  it("converts at the rate of the day paid, and keeps payments for others apart", async () => {
    const [sub, koko] = await store.insert("obligations", [
      { type: "SUBSCRIPTION", title: "Claude" },
      { type: "LOAN", title: "Koko · Kasun's phone", for_other: "true", for_whom: "Kasun" },
    ]);
    await store.insert("payments", [
      { obligation_id: sub.id, paid_on: "2026-11-05", amount: "20", currency: "USD" },
      { obligation_id: sub.id, paid_on: "2026-12-05", amount: "20", currency: "USD" },
      { obligation_id: sub.id, paid_on: "2026-12-06", amount: "15", currency: "AUD" }, // no rate known: stays AUD
      { obligation_id: koko.id, paid_on: "2026-12-07", amount: "10000", currency: "LKR" },
    ]);
    const h = [snap("2026-11-01", [300, 0, 0]), snap("2026-12-01", [330, 0, 0])];
    const s = await spendingSummary(store, "2026-12-16", { convert: { to: "LKR", rate: (c, d) => rateOn(h, c, d, "OD_BUY") } });
    const [nov, dec] = s.months.slice(-2);
    expect(nov.totals).toEqual({ LKR: 6000 });
    expect(dec.totals).toEqual({ LKR: 6600, AUD: 15 });
    expect(dec.byCategory.LKR).toEqual({ SUBSCRIPTION: 6600 });
    expect(dec.converted).toEqual({ USD: 20 });
    expect(dec.forOthers).toEqual({ LKR: 10000 });
    expect(s.currencies).toEqual(["LKR", "AUD"]);

    expect(paidInPeriod(s.months, "month", "2026-12-16")).toEqual([
      { currency: "LKR", amount: 6600 },
      { currency: "AUD", amount: 15 },
    ]);
    expect(paidForOthersInPeriod(s.months, "month", "2026-12-16")).toEqual([{ currency: "LKR", amount: 10000 }]);
    expect(paidForOthersInPeriod(s.months, "last-month", "2026-12-16")).toEqual([]);

    // Deleting the finished plan doesn't turn its payments into your spending.
    await store.softDelete("obligations", koko.id);
    const after = await spendingSummary(store, "2026-12-16", { convert: { to: "LKR", rate: (c, d) => rateOn(h, c, d, "OD_BUY") } });
    expect(after.months.at(-1)!.totals).toEqual({ LKR: 6600, AUD: 15 });
    expect(after.months.at(-1)!.forOthers).toEqual({ LKR: 10000 });
  });

  it("only payments for others: nothing counts as spending or as the start of tracking", async () => {
    const [koko] = await store.insert("obligations", [{ type: "LOAN", title: "Mint Pay", for_other: "true" }]);
    await store.insert("payments", [{ obligation_id: koko.id, paid_on: "2026-12-07", amount: "5000", currency: "LKR" }]);
    const s = await spendingSummary(store, "2026-12-16");
    expect(s.currencies).toEqual([]);
    expect(s.since).toBe("");
    expect(s.months.at(-1)!.forOthers).toEqual({ LKR: 5000 });
  });

  it("an obligation saved as 'for someone else' keeps its reminders and says who it's for", async () => {
    const svc = createPaymentsService({ store, today: "2026-12-16" });
    const o = await svc.createObligation(
      obligationInput.parse({ type: "LOAN", title: "Koko", amount: "3333.33", startDate: "2026-12-20", totalInstallments: 3, forOther: true, forWhom: "Kasun" }),
    );
    expect(o).toMatchObject({ forOther: true, forWhom: "Kasun" });
    expect(o.next?.dueDate).toBe("2026-12-20");
    const mine = await svc.updateObligation(o.id, obligationInput.parse({ type: "LOAN", title: "Koko", amount: "3333.33", startDate: "2026-12-20", totalInstallments: 3, forWhom: "Kasun" }));
    expect(mine).toMatchObject({ forOther: false, forWhom: "" }); // a name without the tick is dropped
  });
});
