"use client";

import { useQuery } from "@tanstack/react-query";
import type { AttachmentDTO, PinnedFieldDTO, SecureFieldDTO, VaultRecordDTO } from "@/server/vault/model";
import { api, ApiRequestError } from "@/lib/api";

export type { AttachmentDTO, PinnedFieldDTO, SecureFieldDTO, VaultRecordDTO };

export interface RecordDetail {
  record: VaultRecordDTO;
  fields: SecureFieldDTO[];
  attachments: AttachmentDTO[];
}

export const vaultKeys = {
  all: ["vault"] as const,
  list: ["vault", "list"] as const,
  detail: (id: string) => ["vault", "detail", id] as const,
  pinned: ["vault", "pinned"] as const,
};

export function useVaultList() {
  return useQuery({ queryKey: vaultKeys.list, queryFn: () => api<{ records: VaultRecordDTO[] }>("/api/vault").then((r) => r.records) });
}

export function useVaultRecord(id: string) {
  return useQuery({ queryKey: vaultKeys.detail(id), queryFn: () => api<RecordDetail>(`/api/vault/${id}`) });
}

export function usePinned() {
  return useQuery({ queryKey: vaultKeys.pinned, queryFn: () => api<{ pinned: PinnedFieldDTO[] }>("/api/pinned").then((r) => r.pinned) });
}

/** How a protected value is unlocked: the PIN, or a Face ID answer. */
export type RevealAuth = { pin: string } | { passkey: unknown };

export function revealField(id: string, purpose: "reveal" | "copy", auth?: string | RevealAuth) {
  const extra = typeof auth === "string" ? { pin: auth } : (auth ?? {});
  return api<{ value: string }>(`/api/fields/${id}/reveal`, { method: "POST", body: { purpose, ...extra } }).then((r) => r.value);
}

export async function uploadAttachment(
  file: File,
  ownerId: string,
  kind = "DOCUMENT",
  ownerType: "vault_record" | "payment" | "invoice" | "purchase_item" | "memo" = "vault_record",
  encrypt = true,
): Promise<AttachmentDTO> {
  const form = new FormData();
  form.set("encrypt", String(encrypt));
  form.set("file", file);
  form.set("ownerType", ownerType);
  form.set("ownerId", ownerId);
  form.set("kind", kind);
  const res = await fetch("/api/attachments", { method: "POST", body: form, credentials: "same-origin" });
  const data = (await res.json().catch(() => ({}))) as { attachment?: AttachmentDTO; error?: { code: string; message: string } };
  if (!res.ok || !data.attachment) {
    // Full navigation on purpose: locking must drop in-memory client state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (data.error?.code === "LOCKED") window.location.assign(`/lock?next=${encodeURIComponent(window.location.pathname)}`);
    throw new ApiRequestError(res.status, data.error?.code ?? "INTERNAL", data.error?.message ?? "Upload failed");
  }
  return data.attachment;
}

/**
 * Runs a save; if the server asks for confirmation (e.g. a card-number-like value),
 * asks the user and re-runs with acknowledgeWarnings = true. Returns null if they cancel.
 */
export async function withConfirmation<T>(
  run: (acknowledge: boolean) => Promise<T>,
  confirm: (warnings: string[]) => Promise<boolean>,
): Promise<T | null> {
  try {
    return await run(false);
  } catch (err) {
    if (err instanceof ApiRequestError && err.code === "NEEDS_CONFIRMATION") {
      const warnings = Array.isArray(err.extra.warnings) ? (err.extra.warnings as string[]) : [err.message];
      return (await confirm(warnings)) ? run(true) : null;
    }
    throw err;
  }
}

export function errorMessage(err: unknown): string {
  return err instanceof ApiRequestError || err instanceof Error ? err.message : "Something went wrong";
}

export type AttachmentOwner = "vault_record" | "payment" | "invoice" | "purchase_item" | "memo";

/** Saves a web link next to an owner's files. */
export function addLink(ownerType: AttachmentOwner, ownerId: string, url: string, title: string, acknowledgeWarnings = false) {
  return api<{ attachment: AttachmentDTO }>("/api/attachments/link", { method: "POST", body: { ownerType, ownerId, url, title, acknowledgeWarnings } }).then((r) => r.attachment);
}
