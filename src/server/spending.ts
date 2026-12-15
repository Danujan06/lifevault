import { OBLIGATION_TYPES, type ObligationType } from "@/lib/payment-meta";
import type { Store } from "@/server/store/types";

/**
 * Money that went out, by month: payments recorded against bills, loans and cards (by the
 * day they were paid), plus purchases (by purchase date). Amounts are kept per currency and
 * never converted; the page charts the main currency and lists any others.
 */
export type SpendCategory = ObligationType | "PURCHASE";
export const SPEND_CATEGORIES: SpendCategory[] = [...OBLIGATION_TYPES, "PURCHASE"];

export interface SpendMonth {
  month: string; // YYYY-MM
  /** currency -> total */
  totals: Record<string, number>;
  /** currency -> category -> total */
  byCategory: Record<string, Partial<Record<SpendCategory, number>>>;
}

export interface SpendingSummary {
  months: SpendMonth[]; // oldest first, `count` months ending with this month
  currencies: string[]; // every currency that appears, most used first
  /**
   * The first month anything was recorded (YYYY-MM, even if before the window), or "" if nothing.
   * Months before it aren't "nothing spent", just not tracked yet, so averages start here.
   */
  since: string;
}

const amountOf = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function monthsEnding(today: string, count: number): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (count - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

export async function spendingSummary(store: Store, today: string, count = 12): Promise<SpendingSummary> {
  const t = await store.batchList(["payments", "obligations", "invoices"]);
  const types = new Map(t.obligations.map((o) => [o.id, (OBLIGATION_TYPES as readonly string[]).includes(o.type) ? (o.type as ObligationType) : "CUSTOM"]));
  const months = monthsEnding(today, count).map((month): SpendMonth => ({ month, totals: {}, byCategory: {} }));
  const index = new Map(months.map((m) => [m.month, m]));
  const use = new Map<string, number>();
  let since = "";

  const add = (date: string, amount: number, currency: string, category: SpendCategory) => {
    const month = /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : "";
    if (month && amount && (!since || month < since)) since = month;
    const m = index.get(month);
    if (!m || !amount) return;
    const cur = currency || "LKR";
    m.totals[cur] = (m.totals[cur] ?? 0) + amount;
    const cats = (m.byCategory[cur] ??= {});
    cats[category] = (cats[category] ?? 0) + amount;
    use.set(cur, (use.get(cur) ?? 0) + 1);
  };

  for (const p of t.payments) add(p.paid_on ?? "", amountOf(p.amount), p.currency, types.get(p.obligation_id) ?? "CUSTOM");
  for (const i of t.invoices) add(i.purchase_date ?? "", amountOf(i.total), i.currency, "PURCHASE");

  return { months, currencies: [...use.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c), since };
}
