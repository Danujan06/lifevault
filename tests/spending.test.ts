import { beforeEach, describe, expect, it } from "vitest";
import { spendingSummary } from "@/server/spending";
import { MemoryStore } from "@/server/store/memory-store";

let store: MemoryStore;
beforeEach(async () => {
  store = new MemoryStore();
  await store.ensureSchema();
});

describe("spending summary", () => {
  it("adds payments by paid month and category, and purchases by purchase month, per currency", async () => {
    const [ins, card] = await store.insert("obligations", [
      { type: "INSURANCE", title: "Car" },
      { type: "CREDIT_CARD", title: "Visa" },
    ]);
    await store.insert("payments", [
      { obligation_id: ins.id, paid_on: "2026-11-03", amount: "48500", currency: "LKR" },
      { obligation_id: card.id, paid_on: "2026-11-20", amount: "1500", currency: "LKR" },
      { obligation_id: card.id, paid_on: "2026-10-20", amount: "20", currency: "USD" },
      { obligation_id: card.id, paid_on: "2025-01-01", amount: "999", currency: "LKR" }, // older than 12 months
    ]);
    await store.insert("invoices", [{ store: "Abans", purchase_date: "2026-11-10", total: "120000", currency: "LKR" }]);

    const s = await spendingSummary(store, "2026-11-28");
    expect(s.months).toHaveLength(12);
    expect(s.months[0].month).toBe("2025-12");
    const nov = s.months.at(-1)!;
    expect(nov.month).toBe("2026-11");
    expect(nov.totals).toEqual({ LKR: 170000 });
    expect(nov.byCategory.LKR).toEqual({ INSURANCE: 48500, CREDIT_CARD: 1500, PURCHASE: 120000 });
    expect(s.months.at(-2)!.totals).toEqual({ USD: 20 });
    expect(s.currencies).toEqual(["LKR", "USD"]);
    expect(s.since).toBe("2025-01"); // tracked from the first record, even outside the window
  });

  it("says when tracking started, and nothing when there is nothing", async () => {
    expect((await spendingSummary(store, "2026-12-16")).since).toBe("");
    const [bill] = await store.insert("obligations", [{ type: "UTILITY", title: "CEB" }]);
    await store.insert("payments", [
      { obligation_id: bill.id, paid_on: "2026-10-05", amount: "0", currency: "LKR" }, // zero: not spending
      { obligation_id: bill.id, paid_on: "2026-11-05", amount: "4500", currency: "LKR" },
    ]);
    expect((await spendingSummary(store, "2026-12-16")).since).toBe("2026-11");
  });
});
