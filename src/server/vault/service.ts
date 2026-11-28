import { createHash, randomUUID } from "node:crypto";
import { findCardNumbers, forbiddenLabel, riskyLabel } from "@/lib/card-guard";
import { linkHost, normaliseLink } from "@/lib/link";
import { cellAad, decryptString, encryptString, isEncrypted, type Keyring } from "@/server/crypto/aead";
import { decryptFile, encryptFile, newFileKey } from "@/server/crypto/file-crypto";
import type { BlobStore } from "@/server/files/blob-store";
import { EXTENSION, sniffType } from "@/server/files/sniff";
import { stripImageMetadata } from "@/server/files/strip-metadata";
import { NotFoundError, type Store, type StoredRow } from "@/server/store/types";
import { NeedsConfirmationError, ValidationError } from "./errors";
import {
  ATTACHMENT_KINDS,
  CATEGORIES,
  DEFAULT_EXPIRY_OFFSETS,
  MAX_UPLOAD_BYTES,
  type AttachmentDTO,
  type AttachmentKind,
  type Category,
  type FieldInput,
  type FieldUpdate,
  type PinnedFieldDTO,
  type RecordInput,
  type SecureFieldDTO,
  type VaultRecordDTO,
} from "./model";

const R = "vault_records";
const F = "secure_fields";
const A = "attachments";
export const OWNER_VAULT = "vault_record";
/** Which table each attachment owner type lives in. */
export const OWNER_TABLES: Record<string, string> = {
  vault_record: R,
  payment: "payments",
  invoice: "invoices",
  purchase_item: "purchase_items",
  memo: "memos",
};

const bool = (v: string) => v === "true";
const list = (v: string) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);
const nums = (v: string) => list(v).map(Number).filter((n) => Number.isInteger(n) && n >= 0);

export function maskHint(value: string): string {
  const compact = value.replace(/\s+/g, "");
  return compact.length >= 8 ? compact.slice(-4) : "";
}

export function maskedText(hint: string): string {
  return hint ? `•••• ${hint}` : "••••••";
}

/** Strips characters that would break a Content-Disposition header or a file system. */
export function safeFilename(name: string, ext: string): string {
  const base = name
    .replace(/\.[^.]*$/, "")
    .replace(/[^\p{L}\p{N} ._()-]+/gu, "_")
    .replace(/^[.\s]+/, "")
    .trim()
    .slice(0, 80);
  return `${base || "file"}.${ext}`;
}

/** Soft-deletes every attachment of the given owners and trashes their blobs. Returns the attachment ids. */
export async function removeOwnedAttachments(store: Store, blobs: BlobStore, ownerType: string, ownerIds: string[], rows?: StoredRow[]): Promise<string[]> {
  const ids = new Set(ownerIds);
  const mine = (rows ?? (await store.list(A))).filter((a) => !a.deleted_at && a.owner_type === ownerType && ids.has(a.owner_id));
  for (const a of mine) {
    await store.softDelete(A, a.id);
    if (a.blob_id) await blobs.remove(a.blob_id).catch(() => undefined);
  }
  return mine.map((a) => a.id);
}

export interface VaultDeps {
  store: Store;
  blobs: BlobStore;
  ring: Keyring;
}

export function createVaultService({ store, blobs, ring }: VaultDeps) {
  const enc = (table: string, column: string, id: string, plain: string) => encryptString(plain, cellAad(table, column, id), ring);
  const dec = (table: string, column: string, id: string, token: string) =>
    isEncrypted(token) ? decryptString(token, cellAad(table, column, id), ring) : "";

  function toFieldDTO(r: StoredRow): SecureFieldDTO {
    return {
      id: r.id,
      recordId: r.record_id,
      label: r.label,
      // Fields that need the PIN show no hint at all.
      masked: maskedText(bool(r.require_pin) ? "" : r.mask_hint),
      requirePin: bool(r.require_pin),
      pinned: bool(r.pinned),
      sortOrder: Number(r.sort_order) || 0,
    };
  }

  function toRecordDTO(r: StoredRow, fields: StoredRow[], attachments: StoredRow[]): VaultRecordDTO {
    return {
      id: r.id,
      category: (CATEGORIES as readonly string[]).includes(r.category) ? (r.category as Category) : "OTHER",
      title: r.title,
      issuer: r.issuer,
      issueDate: r.issue_date,
      expiryDate: r.expiry_date,
      notes: r.notes,
      hasSecureNotes: isEncrypted(r.secure_notes),
      tags: list(r.tags),
      reminderOffsets: r.reminder_offsets ? nums(r.reminder_offsets) : DEFAULT_EXPIRY_OFFSETS,
      pinned: bool(r.pinned),
      fieldCount: fields.filter((f) => f.record_id === r.id).length,
      attachmentCount: attachments.filter((a) => a.owner_type === OWNER_VAULT && a.owner_id === r.id).length,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function toAttachmentDTO(r: StoredRow): AttachmentDTO {
    let filename = "file";
    try {
      // Readable files keep their name in plain text; encrypted ones store it encrypted.
      filename = (isEncrypted(r.filename) ? dec(A, "filename", r.id, r.filename) : r.filename) || "file";
    } catch {
      /* unreadable name; keep the placeholder */
    }
    return {
      id: r.id,
      kind: (ATTACHMENT_KINDS as readonly string[]).includes(r.kind) ? (r.kind as AttachmentKind) : "DOCUMENT",
      filename,
      encrypted: r.kind === "LINK" ? false : r.encrypted !== "false",
      url: r.kind === "LINK" ? r.url : "",
      contentType: r.content_type,
      sizeBytes: Number(r.size_bytes) || 0,
      createdAt: r.created_at,
    };
  }

  /** Collects anything that needs explicit confirmation; throws for content that is never allowed. */
  function guard(texts: string[], labels: string[], acknowledged: boolean) {
    for (const l of labels) {
      if (forbiddenLabel(l)) throw new ValidationError(`"${l}" can't be stored: never save CVVs or one-time codes.`);
    }
    const warnings: string[] = [];
    for (const t of texts) {
      for (const card of findCardNumbers(t)) warnings.push(`Looks like a full card number (${card}). Store only the last 4 digits.`);
    }
    for (const l of labels) {
      if (riskyLabel(l)) warnings.push(`"${l}" looks like a PIN or password. Bank PINs and online-banking passwords shouldn't be stored here.`);
    }
    if (warnings.length && !acknowledged) throw new NeedsConfirmationError(warnings);
  }

  function recordRow(id: string, input: RecordInput): Record<string, string> {
    const row: Record<string, string> = {
      category: input.category,
      title: input.title,
      issuer: input.issuer,
      issue_date: input.issueDate,
      expiry_date: input.expiryDate,
      notes: input.notes,
      tags: [...new Set(input.tags.map((t) => t.toLowerCase().replace(/,/g, " ")))].join(","),
      pinned: String(input.pinned),
    };
    if (input.reminderOffsets) row.reminder_offsets = [...new Set(input.reminderOffsets)].sort((a, b) => b - a).join(",");
    if (input.secureNotes !== undefined) row.secure_notes = input.secureNotes ? enc(R, "secure_notes", id, input.secureNotes) : "";
    return row;
  }

  function fieldRow(id: string, recordId: string, f: Omit<FieldInput, "acknowledgeWarnings">, sortOrder: number) {
    return {
      id,
      record_id: recordId,
      label: f.label,
      value: enc(F, "value", id, f.value),
      mask_hint: maskHint(f.value),
      require_pin: String(f.requirePin),
      pinned: String(f.pinned),
      sort_order: String(sortOrder),
    };
  }

  async function requireRecord(id: string): Promise<StoredRow> {
    const r = await store.get(R, id);
    if (!r || r.deleted_at) throw new NotFoundError(R, id);
    return r;
  }

  async function requireField(id: string): Promise<StoredRow> {
    const f = await store.get(F, id);
    if (!f || f.deleted_at) throw new NotFoundError(F, id);
    return f;
  }

  return {
    async listRecords(): Promise<VaultRecordDTO[]> {
      const t = await store.batchList([R, F, A]);
      return t[R]
        .map((r) => toRecordDTO(r, t[F], t[A]))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.title.localeCompare(b.title));
    },

    async getRecord(id: string) {
      const t = await store.batchList([R, F, A]);
      const r = t[R].find((x) => x.id === id);
      if (!r) throw new NotFoundError(R, id);
      const fields = t[F].filter((f) => f.record_id === id).sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
      const attachments = t[A].filter((a) => a.owner_type === OWNER_VAULT && a.owner_id === id);
      return {
        record: toRecordDTO(r, t[F], t[A]),
        fields: fields.map(toFieldDTO),
        attachments: attachments.map(toAttachmentDTO),
      };
    },

    async createRecord(input: RecordInput, fields: Omit<FieldInput, "acknowledgeWarnings">[] = []): Promise<VaultRecordDTO> {
      guard(
        [input.notes, input.secureNotes ?? "", ...fields.map((f) => f.value)],
        fields.map((f) => f.label),
        input.acknowledgeWarnings,
      );
      const id = randomUUID();
      const [row] = await store.insert(R, [{ id, ...recordRow(id, input) }]);
      if (fields.length) await store.insert(F, fields.map((f, i) => fieldRow(randomUUID(), id, f, i)));
      return toRecordDTO(row, [], []);
    },

    async updateRecord(id: string, input: RecordInput, expectedUpdatedAt?: string): Promise<VaultRecordDTO> {
      await requireRecord(id);
      guard([input.notes, input.secureNotes ?? ""], [], input.acknowledgeWarnings);
      const row = await store.update(R, id, recordRow(id, input), expectedUpdatedAt);
      return toRecordDTO(row, [], []);
    },

    async deleteRecord(id: string): Promise<void> {
      await requireRecord(id);
      const t = await store.batchList([F, A]);
      for (const f of t[F].filter((x) => x.record_id === id)) await store.softDelete(F, f.id);
      await removeOwnedAttachments(store, blobs, OWNER_VAULT, [id], t[A]);
      await store.softDelete(R, id);
    },

    async revealSecureNotes(id: string): Promise<string> {
      const r = await requireRecord(id);
      return dec(R, "secure_notes", id, r.secure_notes);
    },

    async addField(recordId: string, input: FieldInput): Promise<SecureFieldDTO> {
      await requireRecord(recordId);
      guard([input.value], [input.label], input.acknowledgeWarnings);
      const existing = (await store.list(F)).filter((f) => f.record_id === recordId);
      const order = existing.reduce((m, f) => Math.max(m, Number(f.sort_order) || 0), -1) + 1;
      const [row] = await store.insert(F, [fieldRow(randomUUID(), recordId, input, order)]);
      return toFieldDTO(row);
    },

    async updateField(id: string, patch: FieldUpdate): Promise<SecureFieldDTO> {
      const current = await requireField(id);
      guard(patch.value ? [patch.value] : [], patch.label ? [patch.label] : [], patch.acknowledgeWarnings);
      const row: Record<string, string> = {};
      if (patch.label !== undefined) row.label = patch.label;
      if (patch.requirePin !== undefined) row.require_pin = String(patch.requirePin);
      if (patch.pinned !== undefined) row.pinned = String(patch.pinned);
      if (patch.value !== undefined) {
        row.value = enc(F, "value", id, patch.value);
        row.mask_hint = maskHint(patch.value);
      }
      return toFieldDTO(await store.update(F, id, row, current.updated_at));
    },

    async deleteField(id: string): Promise<void> {
      await requireField(id);
      await store.softDelete(F, id);
    },

    async getField(id: string): Promise<SecureFieldDTO> {
      return toFieldDTO(await requireField(id));
    },

    /** Decrypts a secure value. Callers enforce the PIN rule and write the audit entry. */
    async revealField(id: string): Promise<string> {
      const f = await requireField(id);
      return dec(F, "value", id, f.value);
    },

    async listPinned(): Promise<PinnedFieldDTO[]> {
      const t = await store.batchList([R, F]);
      const records = new Map(t[R].map((r) => [r.id, r]));
      return t[F]
        .filter((f) => bool(f.pinned) && records.has(f.record_id))
        .map((f) => {
          const r = records.get(f.record_id)!;
          return { ...toFieldDTO(f), recordTitle: r.title, category: toRecordDTO(r, [], []).category };
        })
        .sort((a, b) => a.recordTitle.localeCompare(b.recordTitle) || a.sortOrder - b.sortOrder);
    },

    async addAttachment(args: {
      ownerType: string;
      ownerId: string;
      kind: AttachmentKind;
      filename: string;
      bytes: Buffer;
      /**
       * false stores a normal file (Drive shows the real photo/PDF, readable by anyone with
       * access to the Google account). Defaults to encrypted.
       */
      encrypt?: boolean;
    }): Promise<AttachmentDTO> {
      const ownerTable = OWNER_TABLES[args.ownerType];
      if (!ownerTable) throw new ValidationError("Unsupported attachment owner");
      const owner = await store.get(ownerTable, args.ownerId);
      if (!owner || owner.deleted_at) throw new NotFoundError(ownerTable, args.ownerId);
      if (args.bytes.length === 0) throw new ValidationError("The file is empty");
      if (args.bytes.length > MAX_UPLOAD_BYTES) throw new ValidationError("Files must be 4 MB or smaller");
      const type = sniffType(args.bytes);
      if (!type) throw new ValidationError("Only JPEG, PNG, WebP photos and PDF files are supported");

      const clean = stripImageMetadata(args.bytes, type); // location data is removed either way
      const id = randomUUID();
      const encrypt = args.encrypt !== false;
      const name = safeFilename(args.filename, EXTENSION[type]);
      const fileKey = encrypt ? newFileKey() : null;
      const blob = fileKey ? encryptFile(clean, fileKey, `${A}:blob:${id}`) : clean;
      const blobId = await blobs.put(blob, fileKey ? undefined : { name, mimeType: type });
      try {
        const [row] = await store.insert(A, [
          {
            id,
            owner_type: args.ownerType,
            owner_id: args.ownerId,
            kind: args.kind,
            filename: fileKey ? enc(A, "filename", id, name) : name,
            content_type: type,
            size_bytes: String(clean.length),
            blob_id: blobId,
            file_key: fileKey ? enc(A, "file_key", id, fileKey.toString("base64")) : "",
            sha256: createHash("sha256").update(blob).digest("hex"),
            encrypted: String(encrypt),
          },
        ]);
        return toAttachmentDTO(row);
      } catch (err) {
        await blobs.remove(blobId).catch(() => undefined);
        throw err;
      }
    },

    /** Saves a web link alongside an owner's files. Nothing is fetched from the address. */
    async addLink(args: { ownerType: string; ownerId: string; url: string; title: string; acknowledgeWarnings?: boolean }): Promise<AttachmentDTO> {
      const ownerTable = OWNER_TABLES[args.ownerType];
      if (!ownerTable) throw new ValidationError("Unsupported attachment owner");
      const owner = await store.get(ownerTable, args.ownerId);
      if (!owner || owner.deleted_at) throw new NotFoundError(ownerTable, args.ownerId);
      const url = normaliseLink(args.url);
      if (!url) throw new ValidationError("Enter a web address starting with https:// (or http://)");
      const title = args.title.trim().slice(0, 120);
      const warnings = [title, url].flatMap((t) => findCardNumbers(t).map((c) => `Looks like a full card number (${c}). Store only the last 4 digits.`));
      if (warnings.length && !args.acknowledgeWarnings) throw new NeedsConfirmationError(warnings);
      const [row] = await store.insert(A, [
        {
          owner_type: args.ownerType,
          owner_id: args.ownerId,
          kind: "LINK",
          filename: title || linkHost(url),
          content_type: "text/uri-list",
          size_bytes: "0",
          blob_id: "",
          file_key: "",
          sha256: "",
          encrypted: "false",
          url,
        },
      ]);
      return toAttachmentDTO(row);
    },

    async listAttachments(ownerType: string, ownerIds: string[]): Promise<AttachmentDTO[]> {
      const ids = new Set(ownerIds);
      return (await store.list(A)).filter((a) => a.owner_type === ownerType && ids.has(a.owner_id)).map(toAttachmentDTO);
    },

    /** Like listAttachments, keeping each file's owner id (e.g. warranty cards per item). */
    async listAttachmentsWithOwner(ownerType: string, ownerIds: string[]): Promise<{ ownerId: string; attachment: AttachmentDTO }[]> {
      const ids = new Set(ownerIds);
      return (await store.list(A))
        .filter((a) => a.owner_type === ownerType && ids.has(a.owner_id))
        .map((a) => ({ ownerId: a.owner_id, attachment: toAttachmentDTO(a) }));
    },

    async getAttachment(id: string): Promise<{ meta: AttachmentDTO; bytes: Buffer }> {
      const row = await store.get(A, id);
      if (!row || row.deleted_at) throw new NotFoundError(A, id);
      if (row.kind === "LINK") throw new ValidationError("This is a link, not a file");
      const blob = await blobs.get(row.blob_id);
      if (row.sha256 && createHash("sha256").update(blob).digest("hex") !== row.sha256) {
        throw new Error("Stored file failed its integrity check");
      }
      if (row.encrypted === "false") {
        // A readable file must still be one of the allowed types (it could have been swapped in Drive).
        if (sniffType(blob) !== row.content_type) throw new Error("Stored file failed its integrity check");
        return { meta: toAttachmentDTO(row), bytes: blob };
      }
      const fileKey = Buffer.from(dec(A, "file_key", id, row.file_key), "base64");
      return { meta: toAttachmentDTO(row), bytes: decryptFile(blob, fileKey, `${A}:blob:${id}`) };
    },

    async deleteAttachment(id: string): Promise<void> {
      const row = await store.get(A, id);
      if (!row || row.deleted_at) throw new NotFoundError(A, id);
      await store.softDelete(A, id);
      if (row.blob_id) await blobs.remove(row.blob_id).catch(() => undefined);
    },
  };
}

export type VaultService = ReturnType<typeof createVaultService>;
