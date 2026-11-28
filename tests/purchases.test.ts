import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { todayIso } from "@/lib/format";
import { parseKeyring } from "@/server/crypto/aead";
import { MemoryBlobStore } from "@/server/files/blob-store";
import { createPaymentsService } from "@/server/payments/service";
import type { z } from "zod";
import { invoiceInput, type InvoiceInput } from "@/server/purchases/model";
import { createPurchasesService } from "@/server/purchases/service";
import { addDays, addMonthsIso } from "@/server/reminders/dates";
import { materialise } from "@/server/reminders/materialise";
import { purchaseItemSpecs } from "@/server/reminders/specs";
import { MemoryStore } from "@/server/store/memory-store";
import type { StoredRow } from "@/server/store/types";
import { NeedsConfirmationError, ValidationError } from "@/server/vault/errors";
import { createVaultService } from "@/server/vault/service";

// Purchase reminders never start before the day an item was added, which is "now";
// so these tests work relative to the real Sri Lanka date.
const TODAY = todayIso();
const ago = (days: number) => addDays(TODAY, -days);

let store: MemoryStore;
let blobs: MemoryBlobStore;
const svc = (today = TODAY) => createPurchasesService({ store, blobs, today });

const invoice = (over: Partial<z.input<typeof invoiceInput>> = {}): InvoiceInput =>
  invoiceInput.parse({
    store: "Abans",
    purchaseDate: ago(10),
    items: [
      { itemName: "Refrigerator", brand: "Samsung", model: "RT42", price: "185000", warrantyMonths: 12, returnDeadline: addDays(TODAY, 4), serviceIntervalMonths: 6 },
      { itemName: "Stabiliser", price: "12500.50", warrantyMonths: 0 },
    ],
    ...over,
  });

const dues = async (sourceId: string) => (await store.list("due_items")).filter((d) => d.source_id === sourceId);
const open = async (sourceId: string, kind?: string) => (await dues(sourceId)).filter((d) => d.status === "OPEN" && (!kind || d.kind === kind));

beforeEach(async () => {
  store = new MemoryStore();
  await store.ensureSchema();
  blobs = new MemoryBlobStore();
});

describe("invoice validation", () => {
  it("needs a store, a real purchase date and at least one named item", () => {
    expect(() => invoiceInput.parse({ store: "", purchaseDate: "2026-01-01", items: [{ itemName: "TV" }] })).toThrow(/Enter the store/);
    expect(() => invoiceInput.parse({ store: "Singer", purchaseDate: "2026-02-30", items: [{ itemName: "TV" }] })).toThrow(/real date/);
    expect(() => invoiceInput.parse({ store: "Singer", purchaseDate: "2026-01-01", items: [] })).toThrow(/at least one item/);
    expect(() => invoiceInput.parse({ store: "Singer", purchaseDate: "2026-01-01", items: [{ itemName: " " }] })).toThrow(/Enter the item/);
  });

  it("rejects bad prices, impossible warranty lengths and a return deadline before the purchase", () => {
    const base = { store: "Singer", purchaseDate: "2026-05-10" };
    expect(() => invoiceInput.parse({ ...base, items: [{ itemName: "TV", price: "12,000" }] })).toThrow(/number like 4500/);
    expect(() => invoiceInput.parse({ ...base, items: [{ itemName: "TV", warrantyMonths: 241 }] })).toThrow();
    expect(() => invoiceInput.parse({ ...base, items: [{ itemName: "TV", warrantyMonths: -1 }] })).toThrow();
    const err = (() => {
      try {
        invoiceInput.parse({ ...base, items: [{ itemName: "TV" }, { itemName: "Fan", returnDeadline: "2026-05-09" }] });
      } catch (e) {
        return e as { issues: { path: (string | number)[]; message: string }[] };
      }
    })();
    expect(err?.issues[0]).toMatchObject({ path: ["items", 1, "returnDeadline"], message: "Return deadline is before the purchase date" });
  });

  it("defaults currency to LKR", () => {
    expect(invoice().currency).toBe("LKR");
  });
});

describe("invoices and items", () => {
  it("saves an invoice with its items, computes warranty expiry and totals the prices", async () => {
    const inv = await svc().createInvoice(invoice());
    expect(inv).toMatchObject({ store: "Abans", total: "197500.50", currency: "LKR" });
    expect(inv.items).toHaveLength(2);
    const [fridge, stab] = inv.items;
    expect(fridge).toMatchObject({ itemName: "Refrigerator", warrantyExpiry: addMonthsIso(ago(10), 12), status: "ACTIVE", store: "Abans", purchaseDate: ago(10) });
    expect(fridge.remainingPct).toBeGreaterThan(95);
    expect(stab).toMatchObject({ warrantyExpiry: "", status: "NONE", remainingPct: null });
    expect((await store.get("purchase_items", fridge.id))!.warranty_expiry).toBe(fridge.warrantyExpiry);
  });

  it("keeps a typed total instead of the sum", async () => {
    const inv = await svc().createInvoice(invoice({ total: "190000" }));
    expect(inv.total).toBe("190000");
  });

  it("asks before storing a card number in notes", async () => {
    await expect(svc().createInvoice(invoice({ notes: "paid with 4111 1111 1111 1111" }))).rejects.toBeInstanceOf(NeedsConfirmationError);
    const items = invoice().items.map((i, n) => (n === 0 ? { ...i, notes: "card 4111111111111111" } : i));
    await expect(svc().createInvoice(invoice({ items }))).rejects.toBeInstanceOf(NeedsConfirmationError);
    await expect(svc().createInvoice(invoice({ notes: "4111 1111 1111 1111", acknowledgeWarnings: true }))).resolves.toBeTruthy();
  });

  it("lists items newest purchase first with their invoice's store", async () => {
    await svc().createInvoice(invoice({ store: "Old shop", purchaseDate: ago(400) }));
    await svc().createInvoice(invoice({ store: "New shop", purchaseDate: ago(1) }));
    const items = await svc().listItems();
    expect(items.map((i) => i.store)).toEqual(["New shop", "New shop", "Old shop", "Old shop"]);
    expect(items.find((i) => i.store === "Old shop" && i.itemName === "Refrigerator")?.status).toBe("EXPIRED");
  });
});

describe("purchase reminders on the timeline", () => {
  it("creates WARRANTY_END, RETURN_CLOSE and SERVICE items for an item", async () => {
    const inv = await svc().createInvoice(invoice());
    const fridge = inv.items[0];
    const items = await open(fridge.id);
    const expiry = addMonthsIso(ago(10), 12);
    expect(items.find((d) => d.kind === "WARRANTY_END")).toMatchObject({ source_type: "WARRANTY", cycle_key: `exp-${expiry}`, due_date: expiry, title: "Refrigerator warranty ends" });
    expect(items.find((d) => d.kind === "RETURN_CLOSE")).toMatchObject({ source_type: "RETURN_WINDOW", cycle_key: `ret-${addDays(TODAY, 4)}`, title: "Return window closes: Refrigerator" });
    const service = items.filter((d) => d.kind === "SERVICE").sort((a, b) => a.due_date.localeCompare(b.due_date));
    expect(service.map((d) => d.cycle_key)).toEqual(["svc-1", "svc-2"]); // 6 and 12 months out, within the 13-month horizon
    expect(service[0]).toMatchObject({ source_type: "SERVICE", due_date: addMonthsIso(ago(10), 6), title: "Service due: Refrigerator" });
    expect(await dues(inv.items[1].id)).toEqual([]); // no warranty, return or service
  });

  it("shows on the dashboard and calendar through the Phase 3 timeline", async () => {
    const inv = await svc().createInvoice(invoice());
    const pay = createPaymentsService({ store, today: TODAY });
    const attention = await pay.attention();
    const ret = attention.find((d) => d.kind === "RETURN_CLOSE");
    expect(ret).toMatchObject({ sourceKind: "PURCHASE", daysLeft: 4, urgency: "soon7" });
    const range = await pay.listDue(TODAY, addMonthsIso(TODAY, 13));
    expect(range.filter((d) => d.sourceId === inv.items[0].id).map((d) => d.kind).sort()).toEqual(["RETURN_CLOSE", "SERVICE", "SERVICE", "WARRANTY_END"]);
    const detail = await pay.getDue(ret!.id);
    expect(detail.purchase).toMatchObject({ invoiceId: inv.id, itemName: "Refrigerator", store: "Abans" });
    // Done and snooze work like any other item; there's nothing to "pay".
    await expect(pay.pay(ret!.id, { paidOn: TODAY, amount: "1", note: "", acknowledgeWarnings: false })).rejects.toBeInstanceOf(ValidationError);
    await pay.snooze(ret!.id, addDays(TODAY, 2));
    expect((await pay.attention()).some((d) => d.id === ret!.id)).toBe(false);
    await pay.resolve(ret!.id, "DONE");
    expect((await store.get("due_items", ret!.id))!.status).toBe("DONE");
  });

  it("editing names keeps the same rows (stable cycle keys); a new warranty length replaces the open item only", async () => {
    const inv = await svc().createInvoice(invoice());
    const fridge = inv.items[0];
    const [warranty] = await open(fridge.id, "WARRANTY_END");
    const serviceIds = (await open(fridge.id, "SERVICE")).map((d) => d.id).sort();
    const [ret] = await open(fridge.id, "RETURN_CLOSE");
    await createPaymentsService({ store, today: TODAY }).resolve(ret.id, "DONE");

    const renamed = invoice().items.map((it, n) => (n === 0 ? { ...it, id: fridge.id, itemName: "Fridge" } : { ...it, id: inv.items[1].id }));
    await svc().updateInvoice(inv.id, invoice({ items: renamed }));
    expect(await store.get("due_items", warranty.id)).toMatchObject({ status: "OPEN", title: "Fridge warranty ends" });
    expect((await open(fridge.id, "SERVICE")).map((d) => d.id).sort()).toEqual(serviceIds);
    expect(await store.get("due_items", ret.id)).toMatchObject({ status: "DONE", title: "Return window closes: Refrigerator" }); // history untouched

    const longer = renamed.map((it, n) => (n === 0 ? { ...it, warrantyMonths: 24 } : it));
    await svc().updateInvoice(inv.id, invoice({ items: longer }));
    expect((await store.get("due_items", warranty.id))!.status).toBe("CANCELLED");
    const [now] = await open(fridge.id, "WARRANTY_END");
    expect(now).toMatchObject({ cycle_key: `exp-${addMonthsIso(ago(10), 24)}` });
  });

  it("changing the service interval moves the same service rows", async () => {
    const inv = await svc().createInvoice(invoice());
    const fridge = inv.items[0];
    const before = (await open(fridge.id, "SERVICE")).sort((a, b) => a.cycle_key.localeCompare(b.cycle_key));
    const items = invoice().items.map((it, n) => (n === 0 ? { ...it, id: fridge.id, serviceIntervalMonths: 4 } : { ...it, id: inv.items[1].id }));
    await svc().updateInvoice(inv.id, invoice({ items }));
    const after = (await open(fridge.id, "SERVICE")).sort((a, b) => a.cycle_key.localeCompare(b.cycle_key));
    expect(after.map((d) => d.cycle_key)).toEqual(["svc-1", "svc-2", "svc-3"]);
    expect(after[0].id).toBe(before[0].id);
    expect(after[0].due_date).toBe(addMonthsIso(ago(10), 4));
  });

  it("moving the purchase date moves the warranty and keeps service rows", async () => {
    const inv = await svc().createInvoice(invoice());
    const fridge = inv.items[0];
    const svc1 = (await open(fridge.id, "SERVICE")).find((d) => d.cycle_key === "svc-1")!;
    const items = invoice().items.map((it, n) => ({ ...it, id: inv.items[n].id }));
    await svc().updateInvoice(inv.id, invoice({ purchaseDate: ago(5), items }));
    expect(await store.get("due_items", svc1.id)).toMatchObject({ status: "OPEN", due_date: addMonthsIso(ago(5), 6) });
    expect((await open(fridge.id, "WARRANTY_END"))[0].due_date).toBe(addMonthsIso(ago(5), 12));
  });

  it("a claim cancels the open warranty reminder; withdrawing it brings the same row back", async () => {
    const inv = await svc().createInvoice(invoice());
    const fridge = inv.items[0];
    const [warranty] = await open(fridge.id, "WARRANTY_END");
    const claimed = await svc().claimItem(fridge.id, TODAY);
    expect(claimed).toMatchObject({ status: "CLAIMED", claimedAt: TODAY });
    expect((await store.get("due_items", warranty.id))!.status).toBe("CANCELLED");
    expect(await open(fridge.id, "SERVICE")).toHaveLength(2); // service carries on
    await svc().claimItem(fridge.id, null);
    expect((await store.get("due_items", warranty.id))!.status).toBe("OPEN");
  });

  it("refuses claims in the future or before the purchase", async () => {
    const inv = await svc().createInvoice(invoice());
    await expect(svc().claimItem(inv.items[0].id, addDays(TODAY, 1))).rejects.toThrow(/future/);
    await expect(svc().claimItem(inv.items[0].id, ago(11))).rejects.toThrow(/before the purchase/);
  });

  it("refuses claims on an item without a warranty, or after the warranty ended", async () => {
    const inv = await svc().createInvoice(
      invoice({
        purchaseDate: ago(400),
        items: [
          { itemName: "Kettle", brand: "", model: "", serialNo: "", price: "", warrantyMonths: 0, returnDeadline: "", serviceIntervalMonths: 0, notes: "" },
          { itemName: "Old TV", brand: "", model: "", serialNo: "", price: "", warrantyMonths: 6, returnDeadline: "", serviceIntervalMonths: 0, notes: "" },
        ],
      }),
    );
    const [kettle, tv] = inv.items;
    await expect(svc().claimItem(kettle.id, TODAY)).rejects.toThrow(/no warranty/);
    await expect(svc().claimItem(tv.id, TODAY)).rejects.toThrow(/already ended/);
    await expect(svc().claimItem(tv.id, tv.warrantyExpiry)).resolves.toMatchObject({ status: "CLAIMED" });
  });

  it("removing an item cancels its open reminders and deletes its files", async () => {
    const inv = await svc().createInvoice(invoice());
    const fridge = inv.items[0];
    const ring = parseKeyring(`k1:${randomBytes(32).toString("base64")}`, "k1");
    const v = createVaultService({ store, blobs, ring });
    const card = await v.addAttachment({ ownerType: "purchase_item", ownerId: fridge.id, kind: "WARRANTY_CARD", filename: "card.pdf", bytes: Buffer.from("%PDF-1.4\n%%EOF") });
    await svc().updateInvoice(inv.id, invoice({ items: [{ ...invoice().items[1], id: inv.items[1].id }] }));
    expect(await open(fridge.id)).toEqual([]);
    expect((await store.get("attachments", card.id))!.deleted_at).not.toBe("");
    expect((await svc().getInvoice(inv.id)).items.map((i) => i.itemName)).toEqual(["Stabiliser"]);
  });

  it("deleting the invoice cancels open reminders, keeps done ones and removes every file", async () => {
    const inv = await svc().createInvoice(invoice());
    const fridge = inv.items[0];
    const ring = parseKeyring(`k1:${randomBytes(32).toString("base64")}`, "k1");
    const v = createVaultService({ store, blobs, ring });
    const receipt = await v.addAttachment({ ownerType: "invoice", ownerId: inv.id, kind: "RECEIPT", filename: "bill.pdf", bytes: Buffer.from("%PDF-1.4\n%%EOF") });
    const [ret] = await open(fridge.id, "RETURN_CLOSE");
    await createPaymentsService({ store, today: TODAY }).resolve(ret.id, "DONE");

    const { attachmentIds } = await svc().deleteInvoice(inv.id);
    expect(attachmentIds).toEqual([receipt.id]);
    expect(await open(fridge.id)).toEqual([]);
    expect((await store.get("due_items", ret.id))!.status).toBe("DONE");
    expect(await svc().listItems()).toEqual([]);
    await expect(svc().getInvoice(inv.id)).rejects.toThrow();
  });

  it("an old receipt doesn't flood Home: dates before the day it was added are skipped", async () => {
    const inv = await svc().createInvoice(
      invoice({ purchaseDate: ago(800), items: [{ itemName: "Old TV", warrantyMonths: 12, returnDeadline: ago(790), serviceIntervalMonths: 12 }] }),
    );
    const items = await dues(inv.items[0].id);
    expect(items.map((d) => d.kind)).toEqual(["SERVICE"]); // only the next yearly service, in the future
    expect(items[0].due_date >= TODAY).toBe(true);
  });

  it("a passed return window is cancelled on the next daily run; a lapsed warranty stays until handled", async () => {
    const inv = await svc().createInvoice(invoice({ items: [{ itemName: "Phone", warrantyMonths: 1, returnDeadline: addDays(TODAY, 1) }], purchaseDate: ago(25) }));
    const id = inv.items[0].id;
    const later = addDays(TODAY, 10);
    await materialise(store, later);
    expect(await open(id, "RETURN_CLOSE")).toEqual([]);
    expect(await open(id, "WARRANTY_END")).toHaveLength(1); // ended in the meantime: overdue until you mark it handled
    expect((await svc(later).listItems())[0].status).toBe("EXPIRED");
  });
});

describe("purchaseItemSpecs (pure)", () => {
  const row = (over: Partial<StoredRow>): StoredRow =>
    ({ id: "it1", created_at: "2026-01-10T03:00:00.000Z", updated_at: "", deleted_at: "", invoice_id: "inv1", item_name: "Fan", warranty_months: "", return_deadline: "", service_interval_months: "", claimed_at: "", ...over }) as StoredRow;
  const inv = { id: "inv1", created_at: "", updated_at: "", purchase_date: "2026-01-10", deleted_at: "" } as StoredRow;

  it("uses the Sri Lanka date of created_at as the start", () => {
    // 20:00 UTC on 9 Jan is already 10 Jan in Colombo.
    const specs = purchaseItemSpecs(row({ created_at: "2026-01-09T20:00:00.000Z", return_deadline: "2026-01-10" }), inv, "2026-01-10");
    expect(specs.map((s) => s.kind)).toEqual(["RETURN_CLOSE"]);
    expect(purchaseItemSpecs(row({ created_at: "2026-01-10T20:00:00.000Z", return_deadline: "2026-01-10" }), inv, "2026-01-10")).toEqual([]);
  });

  it("nothing for a deleted item or a missing invoice", () => {
    expect(purchaseItemSpecs(row({ warranty_months: "12", deleted_at: "x" }), inv, "2026-01-10")).toEqual([]);
    expect(purchaseItemSpecs(row({ warranty_months: "12" }), undefined, "2026-01-10")).toEqual([]);
  });

  it("month-end safe service dates from the purchase date", () => {
    const specs = purchaseItemSpecs(row({ service_interval_months: "1", created_at: "2026-01-31T03:00:00.000Z" }), { ...inv, purchase_date: "2026-01-31" } as StoredRow, "2026-01-31");
    expect(specs.slice(0, 3).map((s) => s.dueDate)).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
  });
});
