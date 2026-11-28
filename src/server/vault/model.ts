import { z } from "zod";
import { CATEGORIES, type Category } from "@/lib/vault-meta";

export { CATEGORIES, type Category };

export const ATTACHMENT_KINDS = ["DOCUMENT", "RECEIPT", "WARRANTY_CARD", "PROOF", "PHOTO", "LINK"] as const;
/** Kinds an uploaded file can have (LINK is only created by the link route). */
export const FILE_KINDS = ["DOCUMENT", "RECEIPT", "WARRANTY_CARD", "PROOF", "PHOTO"] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

/** Things files and links can be attached to (an allow-list). */
export const OWNER_TYPES = ["vault_record", "payment", "invoice", "purchase_item", "memo"] as const;

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, "Not a real date");

const optionalDate = z.union([isoDate, z.literal("")]).default("");

export const recordInput = z
  .object({
    category: z.enum(CATEGORIES),
    title: z.string().trim().min(1, "Title is required").max(120),
    issuer: z.string().trim().max(120).default(""),
    issueDate: optionalDate,
    expiryDate: optionalDate,
    notes: z.string().max(5000).default(""),
    /** undefined = leave unchanged, "" = clear */
    secureNotes: z.string().max(5000).optional(),
    tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
    reminderOffsets: z.array(z.number().int().min(0).max(365)).max(6).optional(),
    pinned: z.boolean().default(false),
    acknowledgeWarnings: z.boolean().default(false),
  })
  .refine((r) => !r.issueDate || !r.expiryDate || r.issueDate <= r.expiryDate, {
    message: "Expiry date is before the issue date",
    path: ["expiryDate"],
  });
export type RecordInput = z.infer<typeof recordInput>;

export const fieldInput = z.object({
  label: z.string().trim().min(1, "Label is required").max(60),
  value: z.string().trim().min(1, "Value is required").max(500),
  requirePin: z.boolean().default(false),
  pinned: z.boolean().default(false),
  acknowledgeWarnings: z.boolean().default(false),
});
export type FieldInput = z.infer<typeof fieldInput>;

/**
 * A patch: only the keys sent are changed. Built without `.partial()` because zod still applies
 * defaults to missing keys, so `{ pinned: true }` would also reset `requirePin` to false.
 */
export const fieldUpdate = z.object({
  label: fieldInput.shape.label.optional(),
  value: fieldInput.shape.value.optional(),
  requirePin: z.boolean().optional(),
  pinned: z.boolean().optional(),
  acknowledgeWarnings: z.boolean().default(false),
});
export type FieldUpdate = z.infer<typeof fieldUpdate>;

export const createRecordInput = z.object({
  record: recordInput,
  fields: z.array(fieldInput.omit({ acknowledgeWarnings: true })).max(20).default([]),
});

/** Default reminder offsets (days before expiry) for documents. */
export const DEFAULT_EXPIRY_OFFSETS = [90, 30, 7, 0];

export interface VaultRecordDTO {
  id: string;
  category: Category;
  title: string;
  issuer: string;
  issueDate: string;
  expiryDate: string;
  notes: string;
  hasSecureNotes: boolean;
  tags: string[];
  reminderOffsets: number[];
  pinned: boolean;
  fieldCount: number;
  attachmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SecureFieldDTO {
  id: string;
  recordId: string;
  label: string;
  /** e.g. "•••• 4821", or "••••••" when the value is too short to show a hint safely. */
  masked: string;
  requirePin: boolean;
  pinned: boolean;
  sortOrder: number;
}

export interface AttachmentDTO {
  id: string;
  kind: AttachmentKind;
  filename: string;
  /** false = stored as a normal file in Drive (readable there); true = encrypted blob. */
  encrypted: boolean;
  /** For kind LINK: the saved web address ("" for files). */
  url: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface PinnedFieldDTO extends SecureFieldDTO {
  recordTitle: string;
  category: Category;
}
