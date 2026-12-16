/**
 * Exchange rates to LKR, as Sampath Bank publishes them. Shared by the browser and the server.
 *
 * Sampath changes its rates at most once or twice a day (not at weekends), so LifeVault keeps a
 * short history: one snapshot per change. A payment in USD is converted at the rate that applied
 * on the day it was paid, so a later jump in the rate doesn't rewrite past months.
 */

/** The three columns Sampath publishes. */
export const FX_COLUMNS = [
  { id: "OD_BUY", label: "O/D buying" },
  { id: "TT_BUY", label: "T/T buying" },
  { id: "TT_SELL", label: "T/T selling" },
] as const;
export type FxColumn = (typeof FX_COLUMNS)[number]["id"];
export const DEFAULT_FX_COLUMN: FxColumn = "OD_BUY";

export const isFxColumn = (v: unknown): v is FxColumn => FX_COLUMNS.some((c) => c.id === v);
export const fxColumnLabel = (c: FxColumn) => FX_COLUMNS.find((x) => x.id === c)!.label;

/** One currency's rates: LKR per 1 unit, in FX_COLUMNS order [O/D buying, T/T buying, T/T selling]. */
export type FxQuote = [number, number, number];

export interface FxSnapshot {
  /** Calendar date (YYYY-MM-DD, Sri Lanka) the rates took effect. */
  date: string;
  /** When they took effect, as the bank says it ("2026-12-16 13:47"), or "" if it didn't say. */
  effective: string;
  /** Currency code -> rates. */
  rates: Record<string, FxQuote>;
  /** Typed in Settings rather than read from the bank. */
  manual?: boolean;
}

export interface FxState {
  /** Oldest first, one entry per change in the rates. */
  history: FxSnapshot[];
  /** Last time the bank answered (ISO timestamp), or "". */
  checkedAt: string;
  /** Last time we asked, answered or not (ISO timestamp), or "". */
  attemptedAt: string;
  /** Why the last attempt failed, or "" if it worked. */
  lastError: string;
}

export const EMPTY_FX: FxState = { history: [], checkedAt: "", attemptedAt: "", lastError: "" };

const COLUMN_INDEX: Record<FxColumn, 0 | 1 | 2> = { OD_BUY: 0, TT_BUY: 1, TT_SELL: 2 };

/**
 * LKR per unit of `currency` on `date`: the last snapshot that took effect on or before that day.
 * Dates before the history starts use the oldest rate known (better than leaving them out).
 * LKR itself is 1; null when the currency was never quoted.
 */
export function rateOn(history: FxSnapshot[], currency: string, date: string, column: FxColumn): number | null {
  if (currency === "LKR") return 1;
  let found: FxQuote | undefined;
  for (const s of history) {
    const q = s.rates[currency];
    if (!q) continue;
    if (s.date <= date || !found) found = q;
    if (s.date > date) break;
  }
  const v = found?.[COLUMN_INDEX[column]];
  return v && v > 0 ? v : null;
}

/** The newest snapshot, if any. */
export const latestFx = (s: FxState): FxSnapshot | null => s.history.at(-1) ?? null;

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/**
 * Sampath's "Wednesday, December 16 2026, 01:47:07 PM" (Sri Lanka time) -> "2026-12-16 13:47".
 * Returns "" when it doesn't look like that.
 */
export function parseSampathTime(s: string): string {
  const m = /([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)/i.exec(s ?? "");
  if (!m) return "";
  const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
  const day = Number(m[2]);
  let hour = Number(m[4]) % 12;
  if (m[6].toUpperCase() === "PM") hour += 12;
  if (!month || day < 1 || day > 31) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${m[3]}-${p(month)}-${p(day)} ${p(hour)}:${m[5]}`;
}

const sameRates = (a: Record<string, FxQuote>, b: Record<string, FxQuote>) => {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k].every((v, j) => v === b[k][j]));
};

/** How many snapshots to keep: rates change about once a working day, so this is roughly 6 months. */
export const FX_HISTORY_LIMIT = 120;

/**
 * Adds a fresh reading to the history: nothing new if the rates haven't changed, replaces the
 * day's entry if they changed again the same day, otherwise appends (dropping the oldest past the limit).
 */
export function addSnapshot(history: FxSnapshot[], snap: FxSnapshot): FxSnapshot[] {
  const last = history.at(-1);
  if (last && sameRates(last.rates, snap.rates)) return history;
  if (last && last.date === snap.date) return [...history.slice(0, -1), snap];
  // A reading dated before the last one (a clock or feed hiccup) must not break the date order.
  if (last && snap.date < last.date) return history;
  return [...history, snap].slice(-FX_HISTORY_LIMIT);
}
