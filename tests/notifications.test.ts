import { beforeEach, describe, expect, it } from "vitest";
import { daysToCover, digestMessage, offsetsFor, reasonOn, selectDigest } from "@/server/notifications/digest";
import { DryRunSender, isPushEndpoint, NoSender, type PushPayload } from "@/server/notifications/push";
import { createNotificationsService, MAX_FAILURES, STALE_CLAIM_MS } from "@/server/notifications/service";
import { createPaymentsService } from "@/server/payments/service";
import { obligationInput } from "@/server/payments/model";
import { MemoryStore } from "@/server/store/memory-store";
import type { StoredRow } from "@/server/store/types";

const TODAY = "2026-11-28";
const due = (over: Partial<StoredRow>): StoredRow =>
  ({ id: "d1", created_at: "", updated_at: "", deleted_at: "", source_type: "OBLIGATION", source_id: "o1", kind: "PAY", title: "Bill", due_date: TODAY, status: "OPEN", snoozed_until: "", ...over }) as StoredRow;
const noSources = { obligations: new Map<string, StoredRow>(), vault: new Map<string, StoredRow>() };

describe("digest selection", () => {
  it("picks lead-time days and the due day", () => {
    const offsets = [7, 3, 1, 0];
    expect(reasonOn(due({ due_date: "2026-12-05" }), offsets, TODAY)).toBe("upcoming"); // 7 days
    expect(reasonOn(due({ due_date: "2026-12-01" }), offsets, TODAY)).toBe("upcoming"); // 3 days
    expect(reasonOn(due({ due_date: "2026-12-02" }), offsets, TODAY)).toBeNull(); // 4 days: no offset
    expect(reasonOn(due({ due_date: TODAY }), [30], TODAY)).toBe("due"); // the due day always counts
  });

  it("nags on the first overdue day and then weekly", () => {
    expect(reasonOn(due({ due_date: "2026-11-27" }), [0], TODAY)).toBe("overdue");
    expect(reasonOn(due({ due_date: "2026-11-26" }), [0], TODAY)).toBeNull();
    expect(reasonOn(due({ due_date: "2026-11-21" }), [0], TODAY)).toBe("overdue"); // 7 days late
    expect(reasonOn(due({ due_date: "2026-11-14" }), [0], TODAY)).toBe("overdue"); // 14
  });

  it("snoozed items stay quiet until the snooze ends, then come back that day", () => {
    expect(reasonOn(due({ due_date: "2026-11-27", snoozed_until: "2026-11-30" }), [0], TODAY)).toBeNull();
    expect(reasonOn(due({ due_date: "2026-11-20", snoozed_until: TODAY }), [0], TODAY)).toBe("snooze-ended");
  });

  it("ignores resolved and cancelled items", () => {
    for (const status of ["DONE", "SKIPPED", "CANCELLED"]) expect(reasonOn(due({ status }), [0], TODAY)).toBeNull();
  });

  it("uses each source's offsets", () => {
    const obligations = new Map([["o1", { reminder_offsets: "14,2" } as unknown as StoredRow]]);
    expect(offsetsFor(due({}), { obligations, vault: new Map() })).toEqual([14, 2]);
    expect(offsetsFor(due({ kind: "STATEMENT" }), { obligations, vault: new Map() })).toEqual([0]);
    expect(offsetsFor(due({ source_type: "VAULT_EXPIRY", source_id: "v" }), noSources)).toEqual([90, 30, 7, 0]);
    expect(offsetsFor(due({ source_type: "WARRANTY" }), noSources)).toEqual([30, 7]);
    expect(offsetsFor(due({ source_type: "RETURN_WINDOW" }), noSources)).toEqual([3, 1, 0]);
    expect(offsetsFor(due({ source_type: "MEMO" }), noSources)).toEqual([0]);
  });

  it("catches up on missed days (up to a week)", () => {
    expect(daysToCover(TODAY, null)).toEqual([TODAY]);
    expect(daysToCover(TODAY, "2026-11-27")).toEqual([TODAY]);
    expect(daysToCover(TODAY, "2026-11-25")).toEqual(["2026-11-26", "2026-11-27", TODAY]);
    expect(daysToCover(TODAY, "2026-10-01")).toHaveLength(8); // capped: 7 days back + today
    // A reminder that fell on a missed day (yesterday, 7 days before due) is still included today.
    const items = selectDigest([due({ due_date: "2026-12-04" })], noSources, TODAY, "2026-11-26");
    expect(items.map((i) => i.daysLeft)).toEqual([6]);
    expect(selectDigest([due({ due_date: "2026-12-04" })], noSources, TODAY, "2026-11-27")).toEqual([]);
  });

  it("writes a short message; minimal mode shows a count only", () => {
    const items = [
      { id: "1", title: "Overdue bill", dueDate: "2026-11-27", daysLeft: -1 },
      { id: "2", title: "Card payment", dueDate: TODAY, daysLeft: 0 },
      { id: "3", title: "Insurance", dueDate: "2026-12-05", daysLeft: 7 },
      { id: "4", title: "Licence", dueDate: "2026-12-28", daysLeft: 30 },
    ];
    expect(digestMessage(items, TODAY, false)).toEqual({
      title: "LifeVault",
      body: "1 due today, 1 overdue, 2 coming up: Overdue bill, Card payment, Insurance, +1 more",
      url: "/",
      tag: `lv-digest-${TODAY}`,
    });
    expect(digestMessage(items, TODAY, true).body).toBe("4 items need attention");
    expect(digestMessage(items.slice(0, 1), TODAY, true).body).toBe("1 item needs attention");
  });
});

describe("push endpoints", () => {
  it("only accepts the browsers' push services (no SSRF)", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPushEndpoint("https://web.push.apple.com/QH0x")).toBe(true);
    expect(isPushEndpoint("https://wns2-par02p.notify.windows.com/w/?token=x")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(isPushEndpoint("https://evil.example.com/push.apple.com")).toBe(false);
    expect(isPushEndpoint("https://169.254.169.254/latest")).toBe(false);
    expect(isPushEndpoint("https://push.apple.com.evil.com/x")).toBe(false);
  });
});

describe("daily run", () => {
  let store: MemoryStore;
  let sent: { endpoint: string; payload: PushPayload }[];
  const svc = (opts: { minimal?: boolean; today?: string } = {}) =>
    createNotificationsService({ store, sender: new DryRunSender(sent), today: opts.today ?? TODAY, minimal: opts.minimal ?? false });
  const sub = (n: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: "p".repeat(65), auth: "a".repeat(16), label: n });

  beforeEach(async () => {
    store = new MemoryStore();
    await store.ensureSchema();
    sent = [];
    await createPaymentsService({ store, today: TODAY }).createObligation(
      obligationInput.parse({ type: "UTILITY", title: "Electricity", amount: "4500", startDate: TODAY }),
    );
  });

  it("sends one digest per day to every device; a second call the same day does nothing", async () => {
    await svc().subscribe(sub("phone"));
    await svc().subscribe(sub("pc"));
    const first = await svc().runDaily();
    expect(first).toMatchObject({ status: "SENT", itemCount: 1, sent: 2 });
    expect(sent[0].payload.body).toBe("1 due today: Electricity");
    expect(JSON.stringify(sent)).not.toContain("4500"); // no amounts in push
    expect(await svc().runDaily()).toMatchObject({ status: "ALREADY_RAN", sent: 0 });
    expect(sent).toHaveLength(2);
    const log = await store.list("notification_log");
    expect(log).toMatchObject([{ dedupe_key: `${TODAY}:digest`, channel: "push", status: "SENT", item_count: "1" }]);
  });

  it("minimal mode leaves titles out", async () => {
    await svc().subscribe(sub("phone"));
    await svc({ minimal: true }).runDaily();
    expect(sent[0].payload.body).toBe("1 item needs attention");
  });

  it("logs the day even when nothing is due or no device is registered", async () => {
    expect(await svc().runDaily()).toMatchObject({ status: "NO_DEVICES", itemCount: 1 });
    expect(await svc({ today: "2026-12-02" }).runDaily()).toMatchObject({ status: "NO_DEVICES" });
    expect(await svc({ today: "2026-12-02" }).runDaily()).toMatchObject({ status: "ALREADY_RAN" });
  });

  it("does nothing (and logs nothing) when push isn't configured", async () => {
    const off = createNotificationsService({ store, sender: new NoSender(), today: TODAY, minimal: false });
    expect(await off.runDaily()).toMatchObject({ status: "PUSH_OFF" });
    expect(await store.list("notification_log")).toEqual([]);
  });

  it("reports FAILED when there were items and devices but no device got the push", async () => {
    await svc().subscribe(sub("gone-device"));
    expect(await svc().runDaily()).toMatchObject({ status: "FAILED", itemCount: 1, sent: 0, failed: 1 });
    expect(await store.list("notification_log")).toMatchObject([{ dedupe_key: `${TODAY}:digest`, status: "FAILED" }]);
  });

  it("a once-a-day job counts only once completed; failed or cut-off runs can be claimed again", async () => {
    const s = svc();
    const t = Date.parse("2026-11-29T03:00:00Z");
    expect(await s.lastSuccess("backup")).toBeNull();
    expect(await s.claimOnce("2026-11-29:backup", "backup", t)).toBe(true);
    expect(await s.claimOnce("2026-11-29:backup", "backup", t + 1000)).toBe(false); // running
    expect(await s.lastSuccess("backup")).toBeNull(); // not done yet
    await s.completeClaim("2026-11-29:backup", "backup");
    expect(await s.lastSuccess("backup")).toBe("2026-11-29");
    expect(await s.claimOnce("2026-11-29:backup", "backup", t + 60 * 60_000)).toBe(false); // done today

    const t2 = Date.parse("2026-12-06T03:00:00Z");
    expect(await s.claimOnce("2026-12-06:backup", "backup", t2)).toBe(true);
    await s.failClaim("2026-12-06:backup", "backup");
    expect(await s.lastSuccess("backup")).toBe("2026-11-29");
    expect(await s.claimOnce("2026-12-06:backup", "backup", t2 + 1000)).toBe(true); // same-day retry after a failure

    // That retry is cut off (never completed): after STALE_CLAIM_MS it can be claimed again.
    expect(await s.claimOnce("2026-12-06:backup", "backup", t2 + 5 * 60_000)).toBe(false);
    expect(await s.claimOnce("2026-12-06:backup", "backup", t2 + STALE_CLAIM_MS + 2000)).toBe(true);
    expect(await s.lastSuccess("backup")).toBe("2026-11-29");
  });

  it("drops subscriptions the push service says are gone, and ones that keep failing", async () => {
    await svc().subscribe(sub("gone-device"));
    await svc().subscribe(sub("ok"));
    const r = await svc().sendTest();
    expect(r).toMatchObject({ sent: 1, failed: 1, removed: 1 });
    expect((await svc().listDevices()).map((d) => d.label)).toEqual(["ok"]);

    const flaky = createNotificationsService({ store, sender: new NoSender(), today: TODAY, minimal: false });
    for (let i = 0; i < MAX_FAILURES; i++) await flaky.sendTest();
    expect(await svc().listDevices()).toEqual([]);
  });

  it("re-subscribing the same endpoint updates the device instead of adding another", async () => {
    await svc().subscribe(sub("phone"));
    await svc().subscribe({ ...sub("phone"), label: "iPhone" });
    const devices = await svc().listDevices();
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({ label: "iPhone", service: "fcm.googleapis.com" });
    expect(JSON.stringify(devices)).not.toContain("/fcm/send/"); // full endpoint never leaves the server
  });

  it("a re-added iPhone app replaces its old, dead subscription (same label, same push service)", async () => {
    const apple = (n: string) => ({ endpoint: `https://web.push.apple.com/${n}`, p256dh: "p".repeat(65), auth: "a".repeat(16), label: "iPhone" });
    await svc().subscribe(apple("old-install"));
    await svc().subscribe(sub("pc")); // a different device is left alone
    const r = await svc().subscribe(apple("new-install"));
    expect(r.replaced).toBe(1);
    const devices = await svc().listDevices();
    expect(devices.map((d) => d.label).sort()).toEqual(["iPhone", "pc"]);
    await svc().sendTest();
    expect(sent.map((s) => s.endpoint).sort()).toEqual(["https://fcm.googleapis.com/fcm/send/pc", "https://web.push.apple.com/new-install"]);
  });

  it("gives each device a fingerprint instead of exposing the endpoint", async () => {
    const d = await svc().subscribe(sub("phone"));
    expect(d.fingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(d.fingerprint).not.toBe((await svc().subscribe(sub("pc"))).fingerprint);
  });

  it("refuses endpoints that aren't push services", async () => {
    await expect(svc().subscribe({ ...sub("x"), endpoint: "https://example.com/hook" })).rejects.toThrow();
  });
});
