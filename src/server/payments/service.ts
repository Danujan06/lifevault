import { randomUUID } from "node:crypto";
import { findCardNumbers } from "@/lib/card-guard";
import { urgencyOf, type ObligationType, type Urgency } from "@/lib/payment-meta";
import { addDays, diffDays } from "@/server/reminders/dates";
import { materialise } from "@/server/reminders/materialise";
import { parseDueRule, parseRecurrence } from "@/server/reminders/recurrence";
import { DUE_KINDS, SOURCE_TYPES } from "@/server/reminders/specs";
import { NotFoundError, type Store, type StoredRow } from "@/server/store/types";
import { NeedsConfirmationError, ValidationError } from "@/server/vault/errors";
import type { DueItemDTO, ObligationDTO, ObligationInput, PaymentDTO } from "./model";

const O = "obligations";
const D = "due_items";
const P = "payments";

const bool = (v: string) => v === "true";
const int = (v: string) => (v && /^\d+$/.test(v) ? Number(v) : 0);
const list = (v: string) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

export function toDueDTO(r: StoredRow): DueItemDTO {
  return {
    id: r.id,
    sourceType: ((SOURCE_TYPES as readonly string[]).includes(r.source_type) ? r.source_type : "OBLIGATION") as DueItemDTO["sourceType"],
    sourceId: r.source_id,
    kind: ((DUE_KINDS as readonly string[]).includes(r.kind) ? r.kind : "PAY") as DueItemDTO["kind"],
    title: r.title,
    dueDate: r.due_date,
    seqNo: r.seq_no ? Number(r.seq_no) : null,
    expectedAmount: r.expected_amount,
    currency: r.currency,
    lowUrgency: bool(r.low_urgency),
    status: (["OPEN", "DONE", "SKIPPED", "CANCELLED"].includes(r.status) ? r.status : "OPEN") as DueItemDTO["status"],
    snoozedUntil: r.snoozed_until,
    resolvedAt: r.resolved_at,
  };
}

function toPaymentDTO(r: StoredRow, attachments: StoredRow[]): PaymentDTO {
  return {
    id: r.id,
    dueItemId: r.due_item_id,
    obligationId: r.obligation_id,
    paidOn: r.paid_on,
    amount: r.amount,
    currency: r.currency,
    note: r.note,
    proofCount: attachments.filter((a) => a.owner_type === "payment" && a.owner_id === r.id).length,
  };
}

function guardNotes(texts: string[], acknowledged: boolean) {
  const warnings = texts.flatMap((t) => findCardNumbers(t).map((c) => `Looks like a full card number (${c}). Store only the last 4 digits.`));
  if (warnings.length && !acknowledged) throw new NeedsConfirmationError(warnings);
}

export interface TimelineItem extends DueItemDTO {
  daysLeft: number;
  urgency: Urgency;
  /** Obligation type, "DOCUMENT" for vault expiries, "PURCHASE" for warranty/return/service, "MEMO". */
  sourceKind: ObligationType | "DOCUMENT" | "PURCHASE" | "MEMO" | "TASK";
  snoozed: boolean;
}

function sourceKindOf(dto: DueItemDTO, obligations: Map<string, StoredRow>): TimelineItem["sourceKind"] {
  switch (dto.sourceType) {
    case "VAULT_EXPIRY":
      return "DOCUMENT";
    case "WARRANTY":
    case "RETURN_WINDOW":
    case "SERVICE":
      return "PURCHASE";
    case "MEMO":
      return "MEMO";
    case "TASK":
      return "TASK";
    default:
      return (obligations.get(dto.sourceId)?.type as ObligationType) ?? "CUSTOM";
  }
}

/** Deep-link context for warranty / return / service items: the item, its invoice and receipt count. */
function purchaseContext(item: DueItemDTO, t: Record<string, StoredRow[]>) {
  if (item.sourceType !== "WARRANTY" && item.sourceType !== "RETURN_WINDOW" && item.sourceType !== "SERVICE") return null;
  const it = t.purchase_items.find((x) => x.id === item.sourceId);
  const inv = it ? t.invoices.find((x) => x.id === it.invoice_id) : undefined;
  if (!it || !inv) return null;
  return {
    itemId: it.id,
    itemName: it.item_name,
    brand: it.brand,
    model: it.model,
    invoiceId: inv.id,
    store: inv.store,
    purchaseDate: inv.purchase_date,
    warrantyExpiry: it.warranty_expiry,
    claimedAt: it.claimed_at,
    returnDeadline: it.return_deadline,
  };
}

function taskContext(item: DueItemDTO, tasks: StoredRow[]) {
  if (item.sourceType !== "TASK") return null;
  const k = tasks.find((x) => x.id === item.sourceId);
  return k ? { id: k.id, title: k.title, notes: k.notes, repeat: k.repeat || "NONE", startDate: k.start_date } : null;
}

function memoContext(item: DueItemDTO, memos: StoredRow[]) {
  if (item.sourceType !== "MEMO") return null;
  const m = memos.find((x) => x.id === item.sourceId);
  return m ? { id: m.id, title: m.title, body: m.body.slice(0, 500) } : null;
}

export interface PaymentsDeps {
  store: Store;
  today: string;
}

export function createPaymentsService({ store, today }: PaymentsDeps) {
  function obligationRow(id: string, i: ObligationInput) {
    return {
      id,
      type: i.type,
      title: i.title,
      provider: i.provider,
      amount: i.amount,
      amount_varies: String(i.amountVaries),
      currency: i.currency,
      recurrence: JSON.stringify(i.type === "CREDIT_CARD" ? { type: "MONTHLY" } : i.recurrence),
      start_date: i.startDate,
      end_date: i.endDate,
      total_installments: i.totalInstallments ? String(i.totalInstallments) : "",
      installments_paid_before: i.installmentsPaidBefore ? String(i.installmentsPaidBefore) : "",
      reminder_offsets: [...new Set(i.reminderOffsets)].sort((a, b) => b - a).join(","),
      auto_debit: String(i.autoDebit),
      vault_record_id: i.vaultRecordId,
      card_last4: i.type === "CREDIT_CARD" ? i.cardLast4 : "",
      statement_day: i.type === "CREDIT_CARD" && i.statementDay ? String(i.statementDay) : "",
      due_rule: i.type === "CREDIT_CARD" && i.dueRule ? JSON.stringify(i.dueRule) : "",
      status: i.status,
      notes: i.notes,
      tags: [...new Set(i.tags.map((t) => t.toLowerCase().replace(/,/g, " ")))].join(","),
      for_other: String(i.forOther),
      for_whom: i.forOther ? i.forWhom : "",
    };
  }

  function toObligationDTO(o: StoredRow, dues: StoredRow[], payments: StoredRow[]): ObligationDTO {
    const mine = dues.filter((d) => d.source_type === "OBLIGATION" && d.source_id === o.id);
    const next = mine
      .filter((d) => d.status === "OPEN" && d.kind !== "STATEMENT")
      .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
    const paid = payments.filter((p) => p.obligation_id === o.id);
    const isCard = o.type === "CREDIT_CARD";
    return {
      id: o.id,
      type: o.type as ObligationType,
      title: o.title,
      provider: o.provider,
      amount: o.amount,
      amountVaries: bool(o.amount_varies),
      currency: o.currency || "LKR",
      recurrence: parseRecurrence(o.recurrence),
      startDate: o.start_date,
      endDate: o.end_date,
      totalInstallments: int(o.total_installments),
      installmentsPaidBefore: int(o.installments_paid_before),
      reminderOffsets: list(o.reminder_offsets).map(Number).filter((n) => Number.isInteger(n)),
      autoDebit: bool(o.auto_debit),
      vaultRecordId: o.vault_record_id,
      cardLast4: o.card_last4,
      statementDay: isCard && o.statement_day ? int(o.statement_day) : null,
      dueRule: isCard && o.due_rule ? parseDueRule(o.due_rule) : null,
      status: (["ACTIVE", "PAUSED", "ENDED"].includes(o.status) ? o.status : "ACTIVE") as ObligationDTO["status"],
      notes: o.notes,
      tags: list(o.tags),
      forOther: bool(o.for_other),
      forWhom: bool(o.for_other) ? (o.for_whom ?? "") : "",
      createdAt: o.created_at,
      updatedAt: o.updated_at,
      next: next ? toDueDTO(next) : null,
      paidCount: int(o.installments_paid_before) + mine.filter((d) => d.status === "DONE" && d.kind !== "STATEMENT").length,
      paidTotal: paid.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    };
  }

  function toTimeline(r: StoredRow, obligations: Map<string, StoredRow>): TimelineItem {
    const dto = toDueDTO(r);
    const daysLeft = diffDays(today, dto.dueDate);
    return {
      ...dto,
      daysLeft,
      urgency: urgencyOf(daysLeft, dto.lowUrgency),
      sourceKind: sourceKindOf(dto, obligations),
      snoozed: Boolean(dto.snoozedUntil && dto.snoozedUntil > today),
    };
  }

  async function requireDue(id: string): Promise<StoredRow> {
    const d = await store.get(D, id);
    if (!d || d.deleted_at) throw new NotFoundError(D, id);
    return d;
  }

  /** A daily to-do keeps its next open days: doing or undoing one re-plans that to-do. */
  async function rescheduleTask(d: StoredRow) {
    if (d.source_type === "TASK") await materialise(store, today, { sourceIds: [d.source_id] });
  }

  async function requireObligation(id: string): Promise<StoredRow> {
    const o = await store.get(O, id);
    if (!o || o.deleted_at) throw new NotFoundError(O, id);
    return o;
  }

  /** Tops up the timeline (13 months ahead) at most once a day; also picks up hand edits in the sheet. */
  async function ensureFresh(getSetting: () => Promise<string | null>, setSetting: (v: string) => Promise<void>) {
    if ((await getSetting()) === today) return;
    await materialise(store, today);
    await setSetting(today);
  }

  return {
    ensureFresh,

    async listObligations(): Promise<ObligationDTO[]> {
      const t = await store.batchList([O, D, P]);
      const order = { ACTIVE: 0, PAUSED: 1, ENDED: 2 } as Record<string, number>;
      return t[O]
        .map((o) => toObligationDTO(o, t[D], t[P]))
        .sort(
          (a, b) =>
            (order[a.status] ?? 3) - (order[b.status] ?? 3) ||
            (a.next?.dueDate ?? "9999").localeCompare(b.next?.dueDate ?? "9999") ||
            a.title.localeCompare(b.title),
        );
    },

    async getObligation(id: string) {
      const t = await store.batchList([O, D, P, "attachments"]);
      const o = t[O].find((x) => x.id === id);
      if (!o) throw new NotFoundError(O, id);
      const obligations = new Map(t[O].map((x) => [x.id, x]));
      const items = t[D].filter((d) => d.source_type === "OBLIGATION" && d.source_id === id && d.status !== "CANCELLED");
      return {
        obligation: toObligationDTO(o, t[D], t[P]),
        upcoming: items
          .filter((d) => d.status === "OPEN")
          .sort((a, b) => a.due_date.localeCompare(b.due_date))
          .slice(0, 12)
          .map((d) => toTimeline(d, obligations)),
        history: items
          .filter((d) => d.status === "DONE" || d.status === "SKIPPED")
          .sort((a, b) => b.due_date.localeCompare(a.due_date))
          .slice(0, 24)
          .map((d) => toTimeline(d, obligations)),
        payments: t[P]
          .filter((p) => p.obligation_id === id)
          .sort((a, b) => b.paid_on.localeCompare(a.paid_on))
          .map((p) => toPaymentDTO(p, t.attachments)),
      };
    },

    async createObligation(input: ObligationInput): Promise<ObligationDTO> {
      guardNotes([input.notes], input.acknowledgeWarnings);
      const id = randomUUID();
      const [row] = await store.insert(O, [obligationRow(id, input)]);
      await materialise(store, today, { sourceType: "OBLIGATION", sourceId: id });
      const t = await store.batchList([D, P]);
      return toObligationDTO(row, t[D], t[P]);
    },

    async updateObligation(id: string, input: ObligationInput, expectedUpdatedAt?: string): Promise<ObligationDTO> {
      await requireObligation(id);
      guardNotes([input.notes], input.acknowledgeWarnings);
      const row = await store.update(O, id, obligationRow(id, input), expectedUpdatedAt);
      await materialise(store, today, { sourceType: "OBLIGATION", sourceId: id });
      const t = await store.batchList([D, P]);
      return toObligationDTO(row, t[D], t[P]);
    },

    async deleteObligation(id: string): Promise<void> {
      await requireObligation(id);
      await store.softDelete(O, id);
      await materialise(store, today, { sourceType: "OBLIGATION", sourceId: id }); // cancels open items; history stays
    },

    /** Timeline items between two dates (inclusive), any status except CANCELLED. */
    async listDue(from: string, to: string): Promise<TimelineItem[]> {
      const t = await store.batchList([D, O]);
      const obligations = new Map(t[O].map((o) => [o.id, o]));
      return t[D]
        .filter((d) => d.status !== "CANCELLED" && d.due_date >= from && d.due_date <= to)
        .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.title.localeCompare(b.title))
        .map((d) => toTimeline(d, obligations));
    },

    /** Dashboard: everything open that is overdue or due within 14 days, snoozed items hidden until their date. */
    async attention(): Promise<TimelineItem[]> {
      const t = await store.batchList([D, O]);
      const obligations = new Map(t[O].map((o) => [o.id, o]));
      const until = addDays(today, 14);
      return t[D]
        .filter((d) => d.status === "OPEN" && d.due_date <= until && !(d.snoozed_until && d.snoozed_until > today))
        .map((d) => toTimeline(d, obligations))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || Number(a.lowUrgency) - Number(b.lowUrgency));
    },

    /** One item with everything needed to act on it: source, previous cycle, payments (the renewal view). */
    async getDue(id: string) {
      const t = await store.batchList([D, O, P, "vault_records", "attachments", "purchase_items", "invoices", "memos", "tasks"]);
      const row = t[D].find((d) => d.id === id);
      if (!row) throw new NotFoundError(D, id);
      const obligations = new Map(t[O].map((o) => [o.id, o]));
      const item = toTimeline(row, obligations);
      const obligation = item.sourceType === "OBLIGATION" ? t[O].find((o) => o.id === item.sourceId) : undefined;
      const vaultId = item.sourceType === "VAULT_EXPIRY" ? item.sourceId : obligation?.vault_record_id;
      const vaultRecord = vaultId ? t.vault_records.find((r) => r.id === vaultId) : undefined;
      const previous = t[D]
        .filter((d) => d.source_id === row.source_id && d.kind === row.kind && d.id !== id && d.due_date < row.due_date && d.status === "DONE")
        .sort((a, b) => b.due_date.localeCompare(a.due_date))[0];
      return {
        item,
        obligation: obligation ? toObligationDTO(obligation, t[D], t[P]) : null,
        document: vaultRecord ? { id: vaultRecord.id, title: vaultRecord.title, expiryDate: vaultRecord.expiry_date, issuer: vaultRecord.issuer } : null,
        payments: t[P].filter((p) => p.due_item_id === id).map((p) => toPaymentDTO(p, t.attachments)),
        previous: previous ? toDueDTO(previous) : null,
        purchase: purchaseContext(item, t),
        memo: memoContext(item, t.memos),
        task: taskContext(item, t.tasks),
        recentPayments: obligation
          ? t[P]
              .filter((p) => p.obligation_id === obligation.id)
              .sort((a, b) => b.paid_on.localeCompare(a.paid_on))
              .slice(0, 3)
              .map((p) => toPaymentDTO(p, t.attachments))
          : [],
      };
    },

    async pay(id: string, input: { paidOn: string; amount: string; note: string; acknowledgeWarnings: boolean }): Promise<PaymentDTO> {
      // Read fresh: the conditional update below compares with the sheet as it is now, so a
      // cached copy changed on another server instance would give a false conflict.
      const d = (await store.list(D, { fresh: true })).find((r) => r.id === id);
      if (!d) throw new NotFoundError(D, id);
      if (d.status !== "OPEN") throw new ValidationError("This item is already resolved");
      if (d.kind !== "PAY" && d.kind !== "CONFIRM_DEBIT") throw new ValidationError("Use Done for this item");
      if (input.paidOn > today) throw new ValidationError("The payment date can't be in the future");
      if (Number(input.amount) <= 0) throw new ValidationError("Enter the amount you paid");
      guardNotes([input.note], input.acknowledgeWarnings);
      // Close the item first, and only if nobody changed it since we read it: a double tap, a
      // retry or a second device then gets a conflict instead of saving a second payment.
      // (Sheets can't do this atomically, so two requests on two server instances within one
      // round trip can still both pass; Undo removes the extra payment.)
      await store.update(D, id, { status: "DONE", resolved_at: new Date().toISOString(), snoozed_until: "" }, d.updated_at);
      // Our own id, so after an error we can tell whether the payment was saved anyway.
      const paymentId = randomUUID();
      try {
        const [p] = await store.insert(P, [
          {
            id: paymentId,
            due_item_id: id,
            obligation_id: d.source_type === "OBLIGATION" ? d.source_id : "",
            paid_on: input.paidOn,
            amount: input.amount,
            currency: d.currency || "LKR",
            note: input.note,
          },
        ]);
        return toPaymentDTO(p, []);
      } catch (err) {
        // Google can save the row and still answer with an error. Only if the payment really
        // isn't there, open the item again so it can be paid (reopening a paid item would
        // invite a second payment).
        const saved = (await store.list(P, { fresh: true }).catch(() => [] as StoredRow[])).find((r) => r.id === paymentId);
        if (saved) return toPaymentDTO(saved, []);
        try {
          await store.update(D, id, { status: "OPEN", resolved_at: "", snoozed_until: d.snoozed_until ?? "" });
        } catch (reopenErr) {
          // Report the original problem; the item stays closed and can be reopened with Undo.
          console.error(`pay: reopening ${D} after a failed payment failed: ${(reopenErr as Error)?.name ?? "error"}`);
        }
        throw err;
      }
    },

    async resolve(id: string, status: "DONE" | "SKIPPED"): Promise<DueItemDTO> {
      const d = await requireDue(id);
      if (d.status !== "OPEN") throw new ValidationError("This item is already resolved");
      const updated = await store.update(D, id, { status, resolved_at: new Date().toISOString(), snoozed_until: "" });
      await rescheduleTask(d);
      return toDueDTO(updated);
    },

    async snooze(id: string, until: string): Promise<DueItemDTO> {
      const d = await requireDue(id);
      if (d.status !== "OPEN") throw new ValidationError("Only open items can be snoozed");
      if (until <= today) throw new ValidationError("Snooze until a future date");
      return toDueDTO(await store.update(D, id, { snoozed_until: until }));
    },

    /** Undo a payment/done/skip: the item is open again and its payments are removed. */
    async reopen(id: string): Promise<DueItemDTO> {
      const d = await requireDue(id);
      if (d.status !== "DONE" && d.status !== "SKIPPED") throw new ValidationError("This item is already open");
      for (const p of (await store.list(P)).filter((x) => x.due_item_id === id)) await store.softDelete(P, p.id);
      const updated = await store.update(D, id, { status: "OPEN", resolved_at: "" });
      await rescheduleTask(d);
      return toDueDTO(updated);
    },
  };
}

export type PaymentsService = ReturnType<typeof createPaymentsService>;
