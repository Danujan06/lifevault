import { describe, expect, it } from "vitest";
import { paidInPeriod, periodMonths } from "@/lib/paid-period";
import type { SpendMonth } from "@/server/spending";

const month = (m: string, lkr: Record<string, number>, usd?: Record<string, number>): SpendMonth => ({
  month: m,
  totals: {},
  byCategory: { LKR: lkr, ...(usd ? { USD: usd } : {}) },
  forOthers: {},
  converted: {},
});

describe("paid in a period", () => {
  const months = [
    month("2026-01", { UTILITY: 1000 }),
    month("2026-10", { UTILITY: 4000, PURCHASE: 90000 }),
    month("2026-11", { LOAN: 25000, CREDIT_CARD: 5000 }, { SUBSCRIPTION: 10 }),
    month("2026-12", { UTILITY: 4500, PURCHASE: 1200 }),
  ];

  it("covers the right months", () => {
    expect(periodMonths("month", "2026-12-16")).toEqual(["2026-12"]);
    expect(periodMonths("last-month", "2026-01-05")).toEqual(["2025-12"]);
    expect(periodMonths("3m", "2026-02-10")).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(periodMonths("year", "2026-03-01")).toEqual(["2026-01", "2026-02", "2026-03"]);
  });

  it("adds payments per currency and leaves purchases out", () => {
    expect(paidInPeriod(months, "month", "2026-12-16")).toEqual([{ currency: "LKR", amount: 4500 }]);
    expect(paidInPeriod(months, "last-month", "2026-12-16")).toEqual([
      { currency: "LKR", amount: 30000 },
      { currency: "USD", amount: 10 },
    ]);
    expect(paidInPeriod(months, "3m", "2026-12-16")).toEqual([
      { currency: "LKR", amount: 38500 },
      { currency: "USD", amount: 10 },
    ]);
    expect(paidInPeriod(months, "year", "2026-12-16")[0]).toEqual({ currency: "LKR", amount: 39500 });
  });

  it("is empty when nothing was paid", () => {
    expect(paidInPeriod([month("2026-12", { PURCHASE: 500 })], "month", "2026-12-16")).toEqual([]);
  });
});
