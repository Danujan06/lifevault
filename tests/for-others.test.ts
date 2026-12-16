import { beforeEach, describe, expect, it } from "vitest";
import { paidForOthersInPeriod, paidInPeriod } from "@/lib/paid-period";
import { obligationInput } from "@/server/payments/model";
import { createPaymentsService } from "@/server/payments/service";
import { spendingSummary } from "@/server/spending";
import { MemoryStore } from "@/server/store/memory-store";

describe("payments made for someone else", () => {
  let store: MemoryStore;
  beforeEach(async () => {
    store = new MemoryStore();
    await store.ensureSchema();
  });

  it("are kept out of your spending, even after the plan is deleted", async () => {
    const [sub, koko] = await store.insert("obligations", [
      { type: "SUBSCRIPTION", title: "Claude" },
      { type: "LOAN", title: "Koko · Kasun's phone", for_other: "true", for_whom: "Kasun" },
    ]);
    await store.insert("payments", [
      { obligation_id: sub.id, paid_on: "2026-11-05", amount: "6000", currency: "LKR" },
      { obligation_id: sub.id, paid_on: "2026-12-05", amount: "6600", currency: "LKR" },
      { obligation_id: sub.id, paid_on: "2026-12-06", amount: "15", currency: "AUD" },
      { obligation_id: koko.id, paid_on: "2026-12-07", amount: "10000", currency: "LKR" },
    ]);
    const s = await spendingSummary(store, "2026-12-16");
    const [nov, dec] = s.months.slice(-2);
    expect(nov.totals).toEqual({ LKR: 6000 });
    expect(dec.totals).toEqual({ LKR: 6600, AUD: 15 });
    expect(dec.byCategory.LKR).toEqual({ SUBSCRIPTION: 6600 });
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
    const after = await spendingSummary(store, "2026-12-16");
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
