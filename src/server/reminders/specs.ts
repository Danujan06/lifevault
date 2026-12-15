import { todayIso } from "@/lib/format";
import { warrantyExpiry } from "@/lib/warranty";
import type { StoredRow } from "@/server/store/types";
import { addDays, addMonthsIso, isValidIso } from "./dates";
import { cardCycles, occurrences, parseDueRule, parseRecurrence } from "./recurrence";

export const SOURCE_TYPES = ["OBLIGATION", "VAULT_EXPIRY", "WARRANTY", "RETURN_WINDOW", "SERVICE", "MEMO", "TASK"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];
export const DUE_KINDS = ["PAY", "CONFIRM_DEBIT", "STATEMENT", "EXPIRY", "WARRANTY_END", "RETURN_CLOSE", "SERVICE", "MEMO", "TASK"] as const;
export type DueKind = (typeof DUE_KINDS)[number];

/** What a source says should exist on the timeline. The materialiser turns these into due_items rows. */
export interface DueSpec {
  sourceType: SourceType;
  sourceId: string;
  kind: DueKind;
  cycleKey: string;
  title: string;
  dueDate: string;
  seqNo: number | null;
  expectedAmount: string;
  currency: string;
  lowUrgency: boolean;
}

export const HORIZON_MONTHS = 13;

export function horizonEnd(today: string): string {
  return addMonthsIso(today, HORIZON_MONTHS);
}

const int = (v: string) => (v && /^\d+$/.test(v) ? Number(v) : 0);

export function obligationSpecs(o: StoredRow, today: string): DueSpec[] {
  if (o.deleted_at || o.status !== "ACTIVE" || !o.start_date) return [];
  const until = horizonEnd(today);
  const autoDebit = o.auto_debit === "true";
  const amount = o.amount_varies === "true" ? "" : o.amount;
  const currency = o.currency || "LKR";
  const base = { sourceType: "OBLIGATION" as const, sourceId: o.id, currency, lowUrgency: autoDebit };
  const payKind: DueKind = autoDebit ? "CONFIRM_DEBIT" : "PAY";

  if (o.type === "CREDIT_CARD") {
    const statementDay = int(o.statement_day) || 1;
    const label = o.card_last4 ? `${o.title} ••${o.card_last4}` : o.title;
    return cardCycles(statementDay, parseDueRule(o.due_rule), o.start_date, until, o.end_date || undefined).flatMap((c) => {
      const items: DueSpec[] = [];
      if (c.statementDate >= o.start_date) {
        items.push({ ...base, kind: "STATEMENT", cycleKey: c.cycleKey, title: `${label} statement`, dueDate: c.statementDate, seqNo: null, expectedAmount: "", lowUrgency: true });
      }
      items.push({ ...base, kind: payKind, cycleKey: c.cycleKey, title: `${label} payment`, dueDate: c.dueDate, seqNo: null, expectedAmount: amount });
      return items;
    });
  }

  const total = int(o.total_installments);
  const paidBefore = int(o.installments_paid_before);
  const maxCount = total ? Math.max(0, total - paidBefore) : undefined;
  return occurrences(parseRecurrence(o.recurrence), o.start_date, until, { endDate: o.end_date || undefined, maxCount }).map((occ) => {
    const seq = total ? paidBefore + occ.index + 1 : null;
    return {
      ...base,
      kind: payKind,
      cycleKey: total ? `seq-${seq}` : occ.cycleKey,
      title: seq ? `${o.title} · ${seq} of ${total}` : o.title,
      dueDate: occ.date,
      seqNo: seq,
      expectedAmount: amount,
    };
  });
}

/** A document with an expiry date gets one EXPIRY item. Renewing (new date) creates a new one. */
export function vaultExpirySpecs(r: StoredRow): DueSpec[] {
  if (r.deleted_at || !r.expiry_date) return [];
  return [
    {
      sourceType: "VAULT_EXPIRY",
      sourceId: r.id,
      kind: "EXPIRY",
      cycleKey: `exp-${r.expiry_date}`,
      title: `${r.title} expires`,
      dueDate: r.expiry_date,
      seqNo: null,
      expectedAmount: "",
      currency: "",
      lowUrgency: false,
    },
  ];
}

/** Sri Lanka calendar date a row was added on: purchase reminders never start before it. */
function addedOn(row: StoredRow): string {
  const t = Date.parse(row.created_at);
  return Number.isNaN(t) ? "0000-01-01" : todayIso(new Date(t));
}

function one(sourceType: SourceType, sourceId: string, kind: DueKind, cycleKey: string, title: string, dueDate: string): DueSpec {
  return { sourceType, sourceId, kind, cycleKey, title, dueDate, seqNo: null, expectedAmount: "", currency: "", lowUrgency: false };
}

/**
 * A purchase item produces up to three kinds of reminder, all with the item id as source:
 *  - WARRANTY_END on the last day of cover (cycle "exp-<date>"), unless the warranty was claimed;
 *  - RETURN_CLOSE on the return deadline (cycle "ret-<date>"), only while the window is still open;
 *  - SERVICE every N months from the purchase date (cycle "svc-<n>", n counted from the purchase,
 *    so changing the interval moves the same rows instead of duplicating them).
 * Dates before the day the item was added are skipped, so entering an old receipt doesn't flood
 * Home with overdue items.
 */
export function purchaseItemSpecs(item: StoredRow, invoice: StoredRow | undefined, today: string): DueSpec[] {
  if (item.deleted_at || !invoice || invoice.deleted_at || !isValidIso(invoice.purchase_date)) return [];
  const from = addedOn(item);
  const name = item.item_name || "Item";
  const out: DueSpec[] = [];

  const expiry = warrantyExpiry(invoice.purchase_date, int(item.warranty_months));
  if (expiry && !item.claimed_at && expiry >= from) {
    out.push(one("WARRANTY", item.id, "WARRANTY_END", `exp-${expiry}`, `${name} warranty ends`, expiry));
  }

  const ret = item.return_deadline;
  if (ret && isValidIso(ret) && ret >= from && ret >= today) {
    out.push(one("RETURN_WINDOW", item.id, "RETURN_CLOSE", `ret-${ret}`, `Return window closes: ${name}`, ret));
  }

  const every = int(item.service_interval_months);
  if (every > 0) {
    const until = horizonEnd(today);
    for (let n = 1; n < 600; n++) {
      const due = addMonthsIso(invoice.purchase_date, n * every);
      if (due > until) break;
      if (due < from) continue;
      out.push(one("SERVICE", item.id, "SERVICE", `svc-${n}`, `Service due: ${name}`, due));
    }
  }
  return out;
}

/** A memo with a remind-on date gets one MEMO item on that day (cycle "rem-<date>"). */
export function memoSpecs(m: StoredRow): DueSpec[] {
  if (m.deleted_at || !m.remind_on || !isValidIso(m.remind_on)) return [];
  return [one("MEMO", m.id, "MEMO", `rem-${m.remind_on}`, m.title || "Memo", m.remind_on)];
}

export const TASK_REPEATS = ["NONE", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
export type TaskRepeat = (typeof TASK_REPEATS)[number];
/** Weekly to-dos are kept 12 weeks ahead (not 13 months) so one task doesn't add 56 rows. */
export const WEEKLY_HORIZON_DAYS = 84;
/**
 * Daily to-dos keep only two open days (the next one and the day after). Missed days aren't
 * kept as overdue: the next refresh cancels them, so a skipped day doesn't pile up on Home.
 */
export const DAILY_OPEN_DAYS = 2;

/**
 * A to-do. One-off: one TASK item on its date (cycle "on-<date>": changing the date replaces the
 * open item, a done one stays done). Repeating: every week / month / year from the start date,
 * computed from the anchor (31st -> month end, no drift); cycles "wk-<n>", "YYYY-MM", "YYYY", so
 * renaming or moving the day updates the same rows. Repeats before the day the to-do was added
 * are skipped, so a past start date doesn't flood Home. Daily: cycle "day-<date>", only the
 * next DAILY_OPEN_DAYS days from today (or from the start date if that's later) that aren't done
 * or skipped yet (`resolvedCycles`), so doing tomorrow's early still leaves a next day open.
 */
export function taskSpecs(t: StoredRow, today: string, resolvedCycles: ReadonlySet<string> = new Set()): DueSpec[] {
  if (t.deleted_at || !isValidIso(t.start_date)) return [];
  const repeat = (TASK_REPEATS as readonly string[]).includes(t.repeat) ? (t.repeat as TaskRepeat) : "NONE";
  const title = t.title || "To-do";
  if (repeat === "NONE") return [one("TASK", t.id, "TASK", `on-${t.start_date}`, title, t.start_date)];
  const from = addedOn(t) < t.start_date ? t.start_date : addedOn(t);
  if (repeat === "DAILY") {
    const first = from > today ? from : today;
    const out: DueSpec[] = [];
    let open = 0;
    for (let i = 0; open < DAILY_OPEN_DAYS && i < 400; i++) {
      const d = addDays(first, i);
      const key = `day-${d}`;
      out.push(one("TASK", t.id, "TASK", key, title, d)); // resolved days are history: the diff leaves them alone
      if (!resolvedCycles.has(key)) open++;
    }
    return out;
  }
  if (repeat === "WEEKLY") {
    const until = addDays(today, WEEKLY_HORIZON_DAYS);
    const out: DueSpec[] = [];
    for (let n = 0; n < 5000; n++) {
      const d = addDays(t.start_date, n * 7);
      if (d > until) break;
      if (d >= from) out.push(one("TASK", t.id, "TASK", `wk-${n}`, title, d));
    }
    return out;
  }
  return occurrences({ type: repeat }, t.start_date, horizonEnd(today))
    .filter((o) => o.date >= from)
    .map((o) => one("TASK", t.id, "TASK", o.cycleKey, title, o.date));
}
