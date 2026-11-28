"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Camera, Eye, FileText, Loader2, Lock, Paperclip, Trash2, Upload } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { formatIsoDate } from "@/lib/format";
import { prepareUpload, UploadPrepError } from "@/lib/image";
import { cn } from "@/lib/utils";
import { errorMessage, uploadAttachment, vaultKeys, type AttachmentDTO } from "./api";

function sizeText(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Hidden file inputs + buttons. "Take photo" opens the camera directly on iPhone. */
export function FilePickers({ onFiles, disabled, compact }: { onFiles: (files: File[]) => void; disabled?: boolean; compact?: boolean }) {
  const pick = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length) onFiles(files);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <input ref={pick} type="file" accept="image/*,application/pdf,.heic,.heif" multiple hidden onChange={handle} data-testid="file-input" />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={handle} />
      <Button type="button" variant="outline" size={compact ? "sm" : "default"} className="md:hidden" disabled={disabled} onClick={() => camera.current?.click()}>
        <Camera />
        Take photo
      </Button>
      <Button type="button" variant="outline" size={compact ? "sm" : "default"} disabled={disabled} onClick={() => pick.current?.click()}>
        <Paperclip />
        Choose file
      </Button>
    </div>
  );
}

/** Accepts dropped files anywhere inside it (desktop). */
export function DropZone({ onFiles, children, className }: { onFiles: (files: File[]) => void; children: React.ReactNode; className?: string }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={cn("relative rounded-xl transition-colors", over && "bg-primary/5 ring-primary ring-2", className)}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
    >
      {children}
      {over && (
        <div className="bg-background/80 pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl text-sm font-medium">
          <Upload className="mr-2 size-4" /> Drop to attach
        </div>
      )}
    </div>
  );
}

/** Prepares (compress/convert) and uploads files one by one. */
export type OwnerType = "vault_record" | "payment" | "invoice" | "purchase_item" | "memo";

/** What an upload is filed as, by owner: receipts on invoices, warranty cards on items. */
const DEFAULT_KIND: Record<OwnerType, string> = {
  vault_record: "DOCUMENT",
  payment: "PROOF",
  invoice: "RECEIPT",
  purchase_item: "WARRANTY_CARD",
  memo: "DOCUMENT",
};

/** Every query that shows attachment counts or files. */
const refreshAll = (qc: ReturnType<typeof useQueryClient>) =>
  Promise.all([vaultKeys.all, ["payments"], ["purchases"], ["memos"]].map((queryKey) => qc.invalidateQueries({ queryKey })));

/**
 * Asks, for every upload, how the files should be stored: encrypted (only LifeVault can open
 * them; Drive shows a .bin) or as normal files you can open in Google Drive.
 * Resolves true / false, or null when cancelled.
 */
export function useStorageChoice() {
  const [count, setCount] = useState<number | null>(null);
  const resolver = useRef<((v: boolean | null) => void) | null>(null);
  const ask = useCallback(
    (n: number) =>
      new Promise<boolean | null>((resolve) => {
        resolver.current = resolve;
        setCount(n);
      }),
    [],
  );
  const close = (v: boolean | null) => {
    resolver.current?.(v);
    resolver.current = null;
    setCount(null);
  };
  const element = (
    <AlertDialog open={count !== null} onOpenChange={(open) => !open && close(null)}>
      <AlertDialogContent data-testid="storage-choice">
        <AlertDialogHeader>
          <AlertDialogTitle>{count === 1 ? "How should this file be stored?" : `How should these ${count} files be stored?`}</AlertDialogTitle>
          <AlertDialogDescription>Location data is removed from photos either way.</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-2">
          <Button className="h-auto justify-start py-3 text-left whitespace-normal" onClick={() => close(true)}>
            <Lock />
            <span>
              <span className="block font-medium">Encrypted</span>
              <span className="block text-xs opacity-90">Only LifeVault can open it. Drive shows an unreadable .bin file.</span>
            </span>
          </Button>
          <Button variant="outline" className="h-auto justify-start py-3 text-left whitespace-normal" onClick={() => close(false)}>
            <Eye />
            <span>
              <span className="block font-medium">Readable in Google Drive</span>
              <span className="text-muted-foreground block text-xs">A normal photo or PDF you can open in Drive. Anyone who gets into your Google account can see it.</span>
            </span>
          </Button>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => close(null)}>Don&apos;t upload</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { ask, element };
}

export function useUploader(ownerId: string | null, ownerType: OwnerType = "vault_record") {
  const qc = useQueryClient();
  const [pending, setPending] = useState<string[]>([]);
  const { ask, element: dialog } = useStorageChoice();

  async function upload(files: File[], to = ownerId): Promise<number> {
    if (!to || !files.length) return 0;
    const encrypt = await ask(files.length);
    if (encrypt === null) return 0;
    let ok = 0;
    for (const original of files) {
      setPending((p) => [...p, original.name]);
      try {
        const prepared = await prepareUpload(original);
        await uploadAttachment(prepared, to, DEFAULT_KIND[ownerType], ownerType, encrypt);
        ok++;
      } catch (err) {
        toast.error(err instanceof UploadPrepError ? err.message : `${original.name}: ${errorMessage(err)}`);
      } finally {
        setPending((p) => p.filter((n) => n !== original.name));
      }
    }
    await refreshAll(qc);
    if (ok) toast.success(ok === 1 ? "File attached" : `${ok} files attached`);
    return ok;
  }

  /** Render `dialog` wherever `upload` is used: it asks how to store each batch. */
  return { upload, pending, dialog };
}

export function AttachmentGrid({
  ownerId,
  attachments,
  ownerType = "vault_record",
  emptyText,
}: {
  ownerId: string;
  attachments: AttachmentDTO[];
  ownerType?: OwnerType;
  emptyText?: string;
}) {
  const qc = useQueryClient();
  const { upload, pending, dialog } = useUploader(ownerId, ownerType);

  async function remove(a: AttachmentDTO) {
    if (!confirm(`Delete "${a.filename}"? It goes to your Drive trash for 30 days.`)) return;
    try {
      await api(`/api/attachments/${a.id}`, { method: "DELETE" });
      await refreshAll(qc);
      toast.success("File deleted");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <DropZone onFiles={upload} className="space-y-3">
      {attachments.length === 0 && pending.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {emptyText ?? "No files yet."} <span className="hidden md:inline">Drop a photo or PDF here, or </span>
          <span className="md:hidden">Take a photo or </span>choose a file.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {attachments.map((a) => (
            <li key={a.id} className="group bg-card relative overflow-hidden rounded-xl border" data-testid="attachment">
              <a href={`/api/attachments/${a.id}`} target="_blank" rel="noopener" className="block">
                {a.contentType.startsWith("image/") ? (
                  // Authenticated, decrypted on request; next/image can't optimise private files.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/attachments/${a.id}?thumb=1`} alt={a.filename} loading="lazy" className="bg-muted aspect-[4/3] w-full object-cover" />
                ) : (
                  <div className="bg-muted text-muted-foreground flex aspect-[4/3] items-center justify-center">
                    <FileText className="size-10" />
                  </div>
                )}
                <div className="p-2">
                  <p className="truncate text-sm font-medium">{a.filename}</p>
                  <p className="text-muted-foreground flex items-center gap-1 text-xs">
                    {a.encrypted ? <Lock className="size-3 shrink-0" aria-label="Encrypted" /> : <Eye className="size-3 shrink-0" aria-label="Readable in Drive" />}
                    <span className="truncate">
                      {a.encrypted ? "Encrypted" : "Readable"} · {sizeText(a.sizeBytes)} · {formatIsoDate(a.createdAt.slice(0, 10))}
                    </span>
                  </p>
                </div>
              </a>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="absolute top-2 right-2 size-9 opacity-90 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                onClick={() => remove(a)}
                aria-label={`Delete ${a.filename}`}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
          {pending.map((name) => (
            <li key={name} className="text-muted-foreground flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-xs">
              <Loader2 className="size-5 animate-spin" />
              <span className="max-w-[90%] truncate">{name}</span>
            </li>
          ))}
        </ul>
      )}
      <FilePickers onFiles={upload} disabled={pending.length > 0} compact />
      {dialog}
    </DropZone>
  );
}
