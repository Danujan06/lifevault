import { addDays, clampDay, parseIso, shiftMonth, toIso } from "./dates";

/**
 * How often an obligation repeats. Every occurrence is computed from the ANCHOR (the first
 * due date), never from the previous occurrence, so a bill on the 31st goes
 * 31 Jan -> 28 Feb -> 31 Mar (no drift to the 28th).
 */
export type Recurrence =
  | { type: "ONCE" }
  | { type: "MONTHLY" }
  | { type: "EVERY_N_MONTHS"; n: number }
  | { type: "YEARLY" };

/** Credit card payment due date: a fixed day of the month, or N days after the statement. */
export type DueRule = { type: "FIXED_DAY"; day: number } | { type: "AFTER_STATEMENT"; days: number };

export interface Occurrence {
  date: string;
  /** Stable id of the nominal period ("2026-12", "2027", "once"), independent of the computed date. */
  cycleKey: string;
  index: number; // 0-based
}

function stepMonths(r: Recurrence): number {
  switch (r.type) {
    case "MONTHLY":
      return 1;
    case "EVERY_N_MONTHS":
      return Math.max(1, Math.floor(r.n));
    case "YEARLY":
      return 12;
    default:
      return 0;
  }
}

/**
 * Occurrences from `anchor` up to and including `until`, stopping at `endDate` and after
 * `maxCount` occurrences when given.
 */
export function occurrences(r: Recurrence, anchor: string, until: string, opts: { endDate?: string; maxCount?: number } = {}): Occurrence[] {
  const out: Occurrence[] = [];
  const limit = opts.endDate && opts.endDate < until ? opts.endDate : until;
  if (r.type === "ONCE") {
    if (anchor <= limit && (opts.maxCount ?? 1) > 0) out.push({ date: anchor, cycleKey: "once", index: 0 });
    return out;
  }
  const a = parseIso(anchor);
  const step = stepMonths(r);
  for (let k = 0; k < 2000; k++) {
    if (opts.maxCount !== undefined && k >= opts.maxCount) break;
    const t = shiftMonth(a.y, a.m, k * step);
    const date = clampDay(t.y, t.m, a.d);
    if (date > limit) break;
    out.push({ date, cycleKey: r.type === "YEARLY" ? String(t.y) : `${t.y}-${String(t.m).padStart(2, "0")}`, index: k });
  }
  return out;
}

export interface CardCycle {
  cycleKey: string; // statement month, "YYYY-MM"
  statementDate: string;
  dueDate: string;
}

/**
 * Credit card cycles: statement on `statementDay` each month; payment due on a fixed day
 * (in the same month if that day is after the statement day, otherwise the next month)
 * or N days after the statement. Starts with the first cycle whose due date is on/after `from`.
 */
export function cardCycles(statementDay: number, rule: DueRule, from: string, until: string, endDate?: string): CardCycle[] {
  const out: CardCycle[] = [];
  const limit = endDate && endDate < until ? endDate : until;
  const f = parseIso(from);
  // Start one month earlier: last month's statement may have its due date in this month.
  for (let k = -1; k < 600; k++) {
    const t = shiftMonth(f.y, f.m, k);
    const statementDate = clampDay(t.y, t.m, statementDay);
    let dueDate: string;
    if (rule.type === "AFTER_STATEMENT") {
      dueDate = addDays(statementDate, rule.days);
    } else {
      const dm = rule.day > statementDay ? t : shiftMonth(t.y, t.m, 1);
      dueDate = clampDay(dm.y, dm.m, rule.day);
    }
    if (statementDate > limit) break;
    if (dueDate < from) continue;
    out.push({ cycleKey: toIso({ y: t.y, m: t.m, d: 1 }).slice(0, 7), statementDate, dueDate });
  }
  return out;
}

export function parseRecurrence(json: string): Recurrence {
  try {
    const r = JSON.parse(json) as Recurrence;
    if (r.type === "EVERY_N_MONTHS" && (!Number.isInteger(r.n) || r.n < 1 || r.n > 120)) return { type: "MONTHLY" };
    if (["ONCE", "MONTHLY", "EVERY_N_MONTHS", "YEARLY"].includes(r.type)) return r;
  } catch {
    /* fall through */
  }
  return { type: "MONTHLY" };
}

export function parseDueRule(json: string): DueRule {
  try {
    const r = JSON.parse(json) as DueRule;
    if (r.type === "FIXED_DAY" && r.day >= 1 && r.day <= 31) return r;
    if (r.type === "AFTER_STATEMENT" && r.days >= 0 && r.days <= 60) return r;
  } catch {
    /* fall through */
  }
  return { type: "AFTER_STATEMENT", days: 21 };
}
