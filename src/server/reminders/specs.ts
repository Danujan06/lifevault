import type { StoredRow } from "@/server/store/types";
import { addMonthsIso } from "./dates";
import { cardCycles, occurrences, parseDueRule, parseRecurrence } from "./recurrence";

export type SourceType = "OBLIGATION" | "VAULT_EXPIRY";
export type DueKind = "PAY" | "CONFIRM_DEBIT" | "STATEMENT" | "EXPIRY";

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
