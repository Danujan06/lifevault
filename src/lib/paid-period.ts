import type { SpendMonth } from "@/server/spending";

/** The periods the Payments page can total what you paid over. */
export const PAID_PERIODS = [
  { id: "month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "3m", label: "Last 3 months" },
  { id: "year", label: "This year" },
] as const;
export type PaidPeriod = (typeof PAID_PERIODS)[number]["id"];

/** The YYYY-MM months a period covers, given today's YYYY-MM-DD. */
export function periodMonths(period: PaidPeriod, today: string): string[] {
  const [y, m] = today.split("-").map(Number);
  const ym = (back: number) => new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 7);
  switch (period) {
    case "month":
      return [ym(0)];
    case "last-month":
      return [ym(1)];
    case "3m":
      return [ym(2), ym(1), ym(0)];
    case "year":
      return Array.from({ length: m }, (_, i) => ym(m - 1 - i));
  }
}

/**
 * What you paid towards bills, loans, cards and other payments in a period, per currency, largest
 * first. Purchases are left out: they're shopping, not payments. Comes from the monthly spending
 * summary (payments by the day they were paid).
 */
export function paidInPeriod(months: SpendMonth[], period: PaidPeriod, today: string): { currency: string; amount: number }[] {
  const want = new Set(periodMonths(period, today));
  const totals = new Map<string, number>();
  for (const m of months) {
    if (!want.has(m.month)) continue;
    for (const [currency, cats] of Object.entries(m.byCategory)) {
      for (const [cat, v] of Object.entries(cats)) {
        if (cat === "PURCHASE" || !v) continue;
        totals.set(currency, (totals.get(currency) ?? 0) + v);
      }
    }
  }
  return [...totals].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => b.amount - a.amount);
}

/** What you paid on other people's behalf in a period (left out of the totals above), per currency. */
export function paidForOthersInPeriod(months: SpendMonth[], period: PaidPeriod, today: string): { currency: string; amount: number }[] {
  const want = new Set(periodMonths(period, today));
  const totals = new Map<string, number>();
  for (const m of months) {
    if (!want.has(m.month)) continue;
    for (const [currency, v] of Object.entries(m.forOthers ?? {})) if (v) totals.set(currency, (totals.get(currency) ?? 0) + v);
  }
  return [...totals].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => b.amount - a.amount);
}
