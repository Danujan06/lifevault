import { z } from "zod";
import type { WarrantyStatus } from "@/lib/warranty";
import { isValidIso } from "@/server/reminders/dates";

const isoDate = z.string().refine(isValidIso, "Not a real date");
const optionalDate = z.union([isoDate, z.literal("")]).default("");
const money = z.union([z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Use a number like 4500 or 4500.50"), z.literal("")]).default("");

export const itemInput = z.object({
  /** Present when editing an existing item of this invoice. */
  id: z.string().uuid().optional(),
  itemName: z.string().trim().min(1, "Enter the item").max(120),
  brand: z.string().trim().max(80).default(""),
  model: z.string().trim().max(80).default(""),
  serialNo: z.string().trim().max(80).default(""),
  price: money,
  warrantyMonths: z.number().int().min(0).max(240).default(0),
  returnDeadline: optionalDate,
  serviceIntervalMonths: z.number().int().min(0).max(120).default(0),
  notes: z.string().max(2000).default(""),
});
export type ItemInput = z.infer<typeof itemInput>;

export const invoiceInput = z
  .object({
    store: z.string().trim().min(1, "Enter the store").max(120),
    purchaseDate: isoDate,
    total: money,
    currency: z.string().regex(/^[A-Z]{3}$/).default("LKR"),
    notes: z.string().max(5000).default(""),
    tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
    items: z.array(itemInput).min(1, "Add at least one item").max(50),
    acknowledgeWarnings: z.boolean().default(false),
  })
  .superRefine((inv, ctx) => {
    inv.items.forEach((it, i) => {
      if (it.returnDeadline && it.returnDeadline < inv.purchaseDate) {
        ctx.addIssue({ code: "custom", path: ["items", i, "returnDeadline"], message: "Return deadline is before the purchase date" });
      }
    });
    const ids = inv.items.map((it) => it.id).filter(Boolean);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["items"], message: "Duplicate item" });
  });
export type InvoiceInput = z.infer<typeof invoiceInput>;

export const claimInput = z.object({
  /** Date the claim was made; null withdraws the claim. */
  claimedOn: z.union([isoDate, z.null()]),
});

export interface PurchaseItemDTO {
  id: string;
  invoiceId: string;
  itemName: string;
  brand: string;
  model: string;
  serialNo: string;
  price: string;
  warrantyMonths: number;
  /** Last day of cover, "" without a warranty. */
  warrantyExpiry: string;
  returnDeadline: string;
  serviceIntervalMonths: number;
  /** Next service date on or after today, "" when there is no interval. */
  nextService: string;
  claimedAt: string;
  notes: string;
  status: WarrantyStatus;
  /** Share of the warranty period left (0-100), null without a warranty. */
  remainingPct: number | null;
  /** Days until the warranty ends (negative once expired), null without a warranty. */
  daysLeft: number | null;
  attachmentCount: number;
  // From the invoice, so the inventory list needs one request.
  store: string;
  purchaseDate: string;
  currency: string;
}

export interface InvoiceDTO {
  id: string;
  store: string;
  purchaseDate: string;
  total: string;
  currency: string;
  notes: string;
  tags: string[];
  items: PurchaseItemDTO[];
  attachmentCount: number;
  createdAt: string;
  updatedAt: string;
}
