import { randomUUID } from "node:crypto";
import { findCardNumbers } from "@/lib/card-guard";
import { warrantyExpiry, warrantyRemainingPct, warrantyStatus } from "@/lib/warranty";
import type { BlobStore } from "@/server/files/blob-store";
import { addMonthsIso, diffDays } from "@/server/reminders/dates";
import { materialise } from "@/server/reminders/materialise";
import { NotFoundError, type Store, type StoredRow } from "@/server/store/types";
import { NeedsConfirmationError, ValidationError } from "@/server/vault/errors";
import { removeOwnedAttachments } from "@/server/vault/service";
import type { InvoiceDTO, InvoiceInput, ItemInput, PurchaseItemDTO } from "./model";

const INV = "invoices";
const IT = "purchase_items";
const A = "attachments";
export const OWNER_INVOICE = "invoice";
export const OWNER_ITEM = "purchase_item";

const int = (v: string) => (v && /^\d+$/.test(v) ? Number(v) : 0);
const list = (v: string) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

function guardText(texts: string[], acknowledged: boolean) {
  const warnings = texts.flatMap((t) => findCardNumbers(t).map((c) => `Looks like a full card number (${c}). Store only the last 4 digits.`));
  if (warnings.length && !acknowledged) throw new NeedsConfirmationError(warnings);
}

/** "4500" + "1200.5" -> "5700.50"; "" when nothing is priced. */
function sumPrices(items: ItemInput[]): string {
  const priced = items.filter((i) => i.price);
  if (!priced.length) return "";
  const cents = priced.reduce((s, i) => s + Math.round(Number(i.price) * 100), 0);
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

export interface PurchasesDeps {
  store: Store;
  blobs: BlobStore;
  today: string;
}

export function createPurchasesService({ store, blobs, today }: PurchasesDeps) {
  function nextService(purchaseDate: string, every: number): string {
    if (!every || !purchaseDate) return "";
    for (let n = 1; n < 1200; n++) {
      const d = addMonthsIso(purchaseDate, n * every);
      if (d >= today) return d;
    }
    return "";
  }

  function toItemDTO(r: StoredRow, inv: StoredRow, attachments: StoredRow[]): PurchaseItemDTO {
    // Always recomputed from the invoice date, so a hand edit of the sheet can't drift.
    const expiry = warrantyExpiry(inv.purchase_date, int(r.warranty_months));
    return {
      id: r.id,
      invoiceId: r.invoice_id,
      itemName: r.item_name,
      brand: r.brand,
      model: r.model,
      serialNo: r.serial_no,
      price: r.price,
      warrantyMonths: int(r.warranty_months),
      warrantyExpiry: expiry,
      returnDeadline: r.return_deadline,
      serviceIntervalMonths: int(r.service_interval_months),
      nextService: nextService(inv.purchase_date, int(r.service_interval_months)),
      claimedAt: r.claimed_at,
      notes: r.notes,
      status: warrantyStatus(expiry, r.claimed_at, today),
      remainingPct: warrantyRemainingPct(inv.purchase_date, expiry, today),
      daysLeft: expiry ? diffDays(today, expiry) : null,
      attachmentCount: attachments.filter((a) => a.owner_type === OWNER_ITEM && a.owner_id === r.id).length,
      store: inv.store,
      purchaseDate: inv.purchase_date,
      currency: inv.currency || "LKR",
    };
  }

  function toInvoiceDTO(inv: StoredRow, items: StoredRow[], attachments: StoredRow[]): InvoiceDTO {
    return {
      id: inv.id,
      store: inv.store,
      purchaseDate: inv.purchase_date,
      total: inv.total,
      currency: inv.currency || "LKR",
      notes: inv.notes,
      tags: list(inv.tags),
      items: items
        .filter((i) => i.invoice_id === inv.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.item_name.localeCompare(b.item_name))
        .map((i) => toItemDTO(i, inv, attachments)),
      attachmentCount: attachments.filter((a) => a.owner_type === OWNER_INVOICE && a.owner_id === inv.id).length,
      createdAt: inv.created_at,
      updatedAt: inv.updated_at,
    };
  }

  function invoiceRow(i: InvoiceInput) {
    return {
      store: i.store,
      purchase_date: i.purchaseDate,
      total: i.total || sumPrices(i.items),
      currency: i.currency,
      notes: i.notes,
      tags: [...new Set(i.tags.map((t) => t.toLowerCase().replace(/,/g, " ")))].join(","),
    };
  }

  function itemRow(invoiceId: string, purchaseDate: string, it: ItemInput) {
    return {
      invoice_id: invoiceId,
      item_name: it.itemName,
      brand: it.brand,
      model: it.model,
      serial_no: it.serialNo,
      price: it.price,
      warranty_months: it.warrantyMonths ? String(it.warrantyMonths) : "",
      warranty_expiry: warrantyExpiry(purchaseDate, it.warrantyMonths),
      return_deadline: it.returnDeadline,
      service_interval_months: it.serviceIntervalMonths ? String(it.serviceIntervalMonths) : "",
      notes: it.notes,
    };
  }

  async function requireInvoice(id: string): Promise<StoredRow> {
    const r = await store.get(INV, id);
    if (!r || r.deleted_at) throw new NotFoundError(INV, id);
    return r;
  }

  async function detail(id: string): Promise<InvoiceDTO> {
    const t = await store.batchList([INV, IT, A]);
    const inv = t[INV].find((x) => x.id === id);
    if (!inv) throw new NotFoundError(INV, id);
    return toInvoiceDTO(inv, t[IT], t[A]);
  }

  return {
    async listInvoices(): Promise<InvoiceDTO[]> {
      const t = await store.batchList([INV, IT, A]);
      return t[INV]
        .map((inv) => toInvoiceDTO(inv, t[IT], t[A]))
        .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || a.store.localeCompare(b.store));
    },

    /** Every item with its invoice's store and date: the inventory. Newest purchases first. */
    async listItems(): Promise<PurchaseItemDTO[]> {
      const t = await store.batchList([INV, IT, A]);
      const invoices = new Map(t[INV].map((i) => [i.id, i]));
      return t[IT]
        .filter((i) => invoices.has(i.invoice_id))
        .map((i) => toItemDTO(i, invoices.get(i.invoice_id)!, t[A]))
        .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || a.itemName.localeCompare(b.itemName));
    },

    getInvoice: detail,

    async createInvoice(input: InvoiceInput): Promise<InvoiceDTO> {
      guardText([input.notes, ...input.items.map((i) => i.notes)], input.acknowledgeWarnings);
      const id = randomUUID();
      await store.insert(INV, [{ id, ...invoiceRow(input) }]);
      const rows = await store.insert(
        IT,
        input.items.map((it) => ({ id: randomUUID(), ...itemRow(id, input.purchaseDate, it) })),
      );
      await materialise(store, today, { sourceIds: rows.map((r) => r.id) });
      return detail(id);
    },

    /**
     * Saves the invoice and its items as a whole: items with an id are updated (their claim is
     * kept), new ones added, missing ones removed with their files. Reminders follow.
     */
    async updateInvoice(id: string, input: InvoiceInput, expectedUpdatedAt?: string): Promise<InvoiceDTO> {
      await requireInvoice(id);
      guardText([input.notes, ...input.items.map((i) => i.notes)], input.acknowledgeWarnings);
      await store.update(INV, id, invoiceRow(input), expectedUpdatedAt);

      const existing = (await store.list(IT)).filter((i) => i.invoice_id === id);
      const byId = new Map(existing.map((i) => [i.id, i]));
      const keep = new Set<string>();
      const inserts: Record<string, string>[] = [];
      for (const it of input.items) {
        if (it.id && byId.has(it.id)) {
          keep.add(it.id);
          await store.update(IT, it.id, itemRow(id, input.purchaseDate, it));
        } else {
          inserts.push({ id: randomUUID(), ...itemRow(id, input.purchaseDate, it) });
        }
      }
      const added = inserts.length ? await store.insert(IT, inserts) : [];
      const removed = existing.filter((i) => !keep.has(i.id));
      for (const r of removed) await store.softDelete(IT, r.id);
      if (removed.length) await removeOwnedAttachments(store, blobs, OWNER_ITEM, removed.map((r) => r.id));

      await materialise(store, today, { sourceIds: [...existing.map((i) => i.id), ...added.map((r) => r.id)] });
      return detail(id);
    },

    /** Removes the invoice, its items and all their files; open reminders are cancelled, done ones kept. */
    async deleteInvoice(id: string): Promise<{ attachmentIds: string[] }> {
      await requireInvoice(id);
      const items = (await store.list(IT)).filter((i) => i.invoice_id === id);
      for (const it of items) await store.softDelete(IT, it.id);
      const attachmentIds = [
        ...(await removeOwnedAttachments(store, blobs, OWNER_INVOICE, [id])),
        ...(await removeOwnedAttachments(store, blobs, OWNER_ITEM, items.map((i) => i.id))),
      ];
      await store.softDelete(INV, id);
      await materialise(store, today, { sourceIds: items.map((i) => i.id) });
      return { attachmentIds };
    },

    /** Records (or withdraws, with null) a warranty claim. A claim ends the warranty reminder. */
    async claimItem(itemId: string, claimedOn: string | null): Promise<PurchaseItemDTO> {
      const item = await store.get(IT, itemId);
      if (!item || item.deleted_at) throw new NotFoundError(IT, itemId);
      const inv = await requireInvoice(item.invoice_id);
      if (claimedOn) {
        if (claimedOn > today) throw new ValidationError("The claim date can't be in the future");
        if (claimedOn < inv.purchase_date) throw new ValidationError("The claim date is before the purchase date");
        const expiry = warrantyExpiry(inv.purchase_date, int(item.warranty_months));
        if (!expiry) throw new ValidationError("This item has no warranty to claim");
        if (claimedOn > expiry) throw new ValidationError("The warranty had already ended on that date");
      }
      const row = await store.update(IT, itemId, { claimed_at: claimedOn ?? "" });
      await materialise(store, today, { sourceIds: [itemId] });
      return toItemDTO(row, inv, await store.list(A));
    },
  };
}

export type PurchasesService = ReturnType<typeof createPurchasesService>;
