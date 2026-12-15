"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FileText, X } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FieldError, RequiredLegend, RequiredMark } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiRequestError } from "@/lib/api";
import { useFormDraft } from "@/lib/use-form-draft";
import { errorMessage, withConfirmation } from "@/features/vault/api";
import { DropZone, FilePickers, usePendingLinks, useUploader } from "@/features/vault/attachments";
import { useWarningConfirm } from "@/features/vault/dialogs";
import { memoKeys, type MemoDTO } from "./api";

const checkClass = "accent-primary size-4";

export function MemoForm({ memo }: { memo?: MemoDTO }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { confirm, element: confirmDialog } = useWarningConfirm();
  const { upload, dialog: storageDialog } = useUploader(null, "memo");
  const [files, setFiles] = useState<File[]>([]);
  const pendingLinks = usePendingLinks("memo");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const { attach: attachDraft, clear: clearDraft } = useFormDraft(`memo:${memo?.id ?? "new"}`);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setReady(true), []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (k: string) => String(f.get(k) ?? "").trim();
    const secureRaw = String(f.get("secureBody") ?? "");
    const clearSecure = f.get("clearSecureBody") === "on";
    const body = {
      title: str("title"),
      body: String(f.get("body") ?? ""),
      secureBody: clearSecure ? "" : secureRaw.trim() ? secureRaw : memo ? undefined : "",
      remindOn: str("remindOn"),
      tags: str("tags")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      pinned: f.get("pinned") === "on",
    };
    const found: Record<string, string> = {};
    if (!body.title) found.title = "Enter a title";
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(Object.keys(found)[0])?.focus();
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      const res = await withConfirmation(
        (ack) =>
          memo
            ? api<{ memo: MemoDTO }>(`/api/memos/${memo.id}`, { method: "PUT", body: { memo: { ...body, acknowledgeWarnings: ack }, expectedUpdatedAt: memo.updatedAt } })
            : api<{ memo: MemoDTO }>("/api/memos", { method: "POST", body: { ...body, acknowledgeWarnings: ack } }),
        confirm,
      );
      if (!res) return;
      if (files.length) await upload(files, res.memo.id);
        if (pendingLinks.links.length) await pendingLinks.saveAll(res.memo.id, confirm);
      await Promise.all([qc.invalidateQueries({ queryKey: memoKeys.all }), qc.invalidateQueries({ queryKey: ["payments"] })]);
      clearDraft();
      toast.success(memo ? "Changes saved" : "Memo saved");
      router.push(`/memos/${res.memo.id}`);
    } catch (err) {
      const field = err instanceof ApiRequestError && typeof err.extra.field === "string" ? err.extra.field.replace(/^memo\./, "") : null;
      if (field && document.getElementById(field)) {
        setErrors({ [field]: errorMessage(err) });
        document.getElementById(field)?.focus();
      } else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={attachDraft} onSubmit={submit} method="post" noValidate className="space-y-4">
      <Card>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <RequiredLegend className="sm:col-span-2" />
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="title">
              Title
              <RequiredMark />
            </Label>
            <Input
              id="title"
              name="title"
              maxLength={120}
              defaultValue={memo?.title}
              placeholder="e.g. AC service centre"
              aria-required="true"
              className="h-11 md:h-9"
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? "title-error" : undefined}
              onInput={() => setErrors({})}
            />
            <FieldError id="title-error" message={errors.title} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="body">Text</Label>
            <Textarea id="body" name="body" rows={5} maxLength={10000} defaultValue={memo?.body} placeholder="Phone numbers, measurements, what was done…" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="remindOn">Remind me on</Label>
            <Input id="remindOn" name="remindOn" type="date" defaultValue={memo?.remindOn} className="h-11 md:h-9" />
            <p className="text-muted-foreground text-xs">Shows on Home and in the calendar on that day.</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="tags">Tags</Label>
            <Input id="tags" name="tags" defaultValue={memo?.tags.join(", ")} placeholder="home, car" className="h-11 md:h-9" />
          </div>
          {/* Never kept in a draft: secure text stays only in this page until you save. */}
          <div className="space-y-1 sm:col-span-2" data-no-draft>
            <Label htmlFor="secureBody">Secure text (encrypted)</Label>
            <Textarea
              id="secureBody"
              name="secureBody"
              rows={2}
              maxLength={5000}
              placeholder={memo?.hasSecureBody ? "Leave empty to keep the current secure text" : "Encrypted, never searchable"}
            />
            {memo?.hasSecureBody && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="clearSecureBody" className={checkClass} /> Remove the current secure text
              </label>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="pinned" defaultChecked={memo?.pinned} className={checkClass} /> Pin to the top
          </label>
        </CardContent>
      </Card>

      {!memo && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Photos or PDFs</CardTitle>
            <CardDescription>Optional. You can add more later.</CardDescription>
          </CardHeader>
          <CardContent>
            <DropZone onFiles={(fs) => setFiles((cur) => [...cur, ...fs])} className="space-y-3">
              {files.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {files.map((file, i) => (
                    <li key={`${file.name}-${i}`} className="bg-muted flex max-w-full items-center gap-2 rounded-lg py-1 pr-1 pl-3 text-sm">
                      <FileText className="size-4 shrink-0" />
                      <span className="truncate">{file.name}</span>
                      <button type="button" className="hover:bg-background rounded p-1" aria-label={`Remove ${file.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}>
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {pendingLinks.chips}
              <FilePickers onFiles={(fs) => setFiles((cur) => [...cur, ...fs])} onLink={pendingLinks.add} />
            </DropZone>
          </CardContent>
        </Card>
      )}

      {formError && (
        <p role="alert" className="text-destructive text-sm">
          {formError}
        </p>
      )}
      <div className="max-md:glass sticky bottom-[calc(4.5rem+max(0.75rem,env(safe-area-inset-bottom)))] z-30 flex gap-2 rounded-2xl border p-2 md:static md:rounded-none md:border-0 md:p-0">
        <Button type="submit" size="lg" className="h-12 flex-1 text-base sm:flex-none" disabled={!ready || busy}>
          {busy ? "Saving…" : memo ? "Save changes" : "Save"}
        </Button>
        <Button type="button" variant="outline" size="lg" className="h-12" onClick={() => (clearDraft(), router.back())}>
          Cancel
        </Button>
      </div>
      {confirmDialog}
      {storageDialog}
      {pendingLinks.dialog}
    </form>
  );
}
