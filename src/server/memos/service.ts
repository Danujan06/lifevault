import { randomUUID } from "node:crypto";
import { findCardNumbers } from "@/lib/card-guard";
import { cellAad, decryptString, encryptString, isEncrypted, type Keyring } from "@/server/crypto/aead";
import type { BlobStore } from "@/server/files/blob-store";
import { materialise } from "@/server/reminders/materialise";
import { NotFoundError, type Store, type StoredRow } from "@/server/store/types";
import { NeedsConfirmationError } from "@/server/vault/errors";
import { removeOwnedAttachments } from "@/server/vault/service";
import type { MemoDTO, MemoInput } from "./model";

const M = "memos";
export const OWNER_MEMO = "memo";

const list = (v: string) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

export interface MemosDeps {
  store: Store;
  blobs: BlobStore;
  ring: Keyring;
  today: string;
}

export function createMemosService({ store, blobs, ring, today }: MemosDeps) {
  const enc = (id: string, plain: string) => encryptString(plain, cellAad(M, "secure_body", id), ring);

  function toDTO(r: StoredRow, attachments: StoredRow[], dues: StoredRow[]): MemoDTO {
    const due = dues.find((d) => d.source_type === "MEMO" && d.source_id === r.id && d.cycle_key === `rem-${r.remind_on}` && d.status !== "CANCELLED");
    return {
      id: r.id,
      title: r.title,
      body: r.body,
      hasSecureBody: isEncrypted(r.secure_body),
      remindOn: r.remind_on,
      tags: list(r.tags),
      pinned: r.pinned === "true",
      attachmentCount: attachments.filter((a) => a.owner_type === OWNER_MEMO && a.owner_id === r.id).length,
      reminder: due ? { id: due.id, status: due.status as "OPEN" | "DONE" | "SKIPPED", snoozedUntil: due.snoozed_until } : null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function row(id: string, i: MemoInput): Record<string, string> {
    const r: Record<string, string> = {
      title: i.title,
      body: i.body,
      remind_on: i.remindOn,
      pinned: String(i.pinned),
      tags: [...new Set(i.tags.map((t) => t.toLowerCase().replace(/,/g, " ")))].join(","),
    };
    if (i.secureBody !== undefined) r.secure_body = i.secureBody ? enc(id, i.secureBody) : "";
    return r;
  }

  function guard(i: MemoInput) {
    const warnings = [i.title, i.body, i.secureBody ?? ""].flatMap((t) =>
      findCardNumbers(t).map((c) => `Looks like a full card number (${c}). Store only the last 4 digits.`),
    );
    if (warnings.length && !i.acknowledgeWarnings) throw new NeedsConfirmationError(warnings);
  }

  async function requireMemo(id: string): Promise<StoredRow> {
    const r = await store.get(M, id);
    if (!r || r.deleted_at) throw new NotFoundError(M, id);
    return r;
  }

  async function one(id: string): Promise<MemoDTO> {
    const t = await store.batchList([M, "attachments", "due_items"]);
    const r = t[M].find((x) => x.id === id);
    if (!r) throw new NotFoundError(M, id);
    return toDTO(r, t.attachments, t.due_items);
  }

  return {
    /** Pinned first, then most recently changed. */
    async listMemos(): Promise<MemoDTO[]> {
      const t = await store.batchList([M, "attachments", "due_items"]);
      return t[M]
        .map((r) => toDTO(r, t.attachments, t.due_items))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
    },

    getMemo: one,

    async createMemo(input: MemoInput): Promise<MemoDTO> {
      guard(input);
      const id = randomUUID();
      await store.insert(M, [{ id, ...row(id, input) }]);
      await materialise(store, today, { sourceIds: [id] });
      return one(id);
    },

    async updateMemo(id: string, input: MemoInput, expectedUpdatedAt?: string): Promise<MemoDTO> {
      await requireMemo(id);
      guard(input);
      await store.update(M, id, row(id, input), expectedUpdatedAt);
      await materialise(store, today, { sourceIds: [id] });
      return one(id);
    },

    async deleteMemo(id: string): Promise<{ attachmentIds: string[] }> {
      await requireMemo(id);
      const attachmentIds = await removeOwnedAttachments(store, blobs, OWNER_MEMO, [id]);
      await store.softDelete(M, id);
      await materialise(store, today, { sourceIds: [id] });
      return { attachmentIds };
    },

    /** Decrypts the secure body. The route writes the audit entry. */
    async revealSecureBody(id: string): Promise<string> {
      const r = await requireMemo(id);
      return isEncrypted(r.secure_body) ? decryptString(r.secure_body, cellAad(M, "secure_body", id), ring) : "";
    },
  };
}

export type MemosService = ReturnType<typeof createMemosService>;
