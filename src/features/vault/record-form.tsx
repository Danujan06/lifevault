"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FileText, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FieldError, RequiredLegend, RequiredMark, selectClass } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiRequestError } from "@/lib/api";
import { linkHost } from "@/lib/link";
import { CATEGORIES, CATEGORY_META, type Category } from "@/lib/vault-meta";
import { errorMessage, vaultKeys, withConfirmation, type VaultRecordDTO } from "./api";
import { DropZone, FilePickers, usePendingLinks, useUploader } from "./attachments";
import { useWarningConfirm } from "./dialogs";
import { LabelPicker } from "./label-picker";

const checkClass = "accent-primary size-4";

interface Props {
  mode: "create" | "edit";
  record?: VaultRecordDTO;
  defaultCategory?: Category;
}

export function RecordForm({ mode, record, defaultCategory }: Props) {
  const router = useRouter();
  const qc = useQueryClient();
  const { confirm, element: confirmDialog } = useWarningConfirm();
  const { upload, dialog: storageDialog } = useUploader(null);
  const [files, setFiles] = useState<File[]>([]);
  const pendingLinks = usePendingLinks("vault_record");
  const [fieldRows, setFieldRows] = useState<number[]>(mode === "create" ? [0] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clearError = (key: string) =>
    setErrors((e) => (e[key] ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== key)) : e));
  const inv = (key: string) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${key}-error` : undefined,
  });
  const [ready, setReady] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setReady(true), []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (k: string) => String(f.get(k) ?? "").trim();

    const secureNotesRaw = String(f.get("secureNotes") ?? "");
    const clearSecure = f.get("clearSecureNotes") === "on";
    const recordBody = {
      category: str("category"),
      title: str("title"),
      issuer: str("issuer"),
      issueDate: str("issueDate"),
      expiryDate: str("expiryDate"),
      notes: String(f.get("notes") ?? ""),
      secureNotes: clearSecure ? "" : secureNotesRaw.trim() ? secureNotesRaw : mode === "create" ? "" : undefined,
      tags: str("tags")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      pinned: f.get("pinned") === "on",
    };
    const fields = fieldRows
      .map((i) => ({
        label: str(`field-${i}-label`),
        value: str(`field-${i}-value`),
        requirePin: f.get(`field-${i}-requirePin`) === "on",
        pinned: f.get(`field-${i}-pinned`) === "on",
      }))
      .map((x, idx) => ({ ...x, row: fieldRows[idx] }));

    // No title? Name it after what's being saved: the first secure number's label ("OSA Mailer"),
    // else the first file or link. Saving a code shouldn't need a second, made-up name.
    if (!recordBody.title && mode === "create") {
      const link = pendingLinks.links[0];
      recordBody.title = (
        fields.find((x) => x.label && x.value)?.label ||
        files[0]?.name.replace(/\.[^.]+$/, "") ||
        (link ? link.title || linkHost(link.url) : "")
      ).slice(0, 120);
    }

    // Validate before sending, so every problem is shown next to its field.
    const found: Record<string, string> = {};
    if (!recordBody.title) found.title = mode === "create" ? "Enter a title, or add a secure number, file or link below" : "Enter a title";
    if (recordBody.issueDate && recordBody.expiryDate && recordBody.expiryDate < recordBody.issueDate) {
      found.expiryDate = "Expiry date is before the issue date";
    }
    for (const x of fields) {
      if (!x.label && !x.value) continue; // an untouched row is fine
      if (!x.label) found[`field-${x.row}-label`] = "Choose or type a label";
      if (!x.value) found[`field-${x.row}-value`] = "Enter the value";
    }
    setErrors(found);
    if (Object.keys(found).length) {
      setError(null);
      document.getElementById(Object.keys(found)[0])?.focus();
      return;
    }
    const filledFields = fields
      .filter((x) => x.label && x.value)
      .map((x) => ({ label: x.label, value: x.value, requirePin: x.requirePin, pinned: x.pinned }));

    setBusy(true);
    setError(null);
    try {
      if (mode === "create") {
        const res = await withConfirmation(
          (ack) =>
            api<{ record: VaultRecordDTO }>("/api/vault", {
              method: "POST",
              body: { record: { ...recordBody, acknowledgeWarnings: ack }, fields: filledFields },
            }),
          confirm,
        );
        if (!res) return;
        if (files.length) await upload(files, res.record.id);
        if (pendingLinks.links.length) await pendingLinks.saveAll(res.record.id, confirm);
        await qc.invalidateQueries({ queryKey: vaultKeys.all });
        toast.success("Saved to your vault");
        router.push(`/vault/${res.record.id}`);
      } else if (record) {
        const res = await withConfirmation(
          (ack) =>
            api<{ record: VaultRecordDTO }>(`/api/vault/${record.id}`, {
              method: "PUT",
              body: { record: { ...recordBody, reminderOffsets: record.reminderOffsets, acknowledgeWarnings: ack }, expectedUpdatedAt: record.updatedAt },
            }),
          confirm,
        );
        if (!res) return;
        await qc.invalidateQueries({ queryKey: vaultKeys.all });
        toast.success("Changes saved");
        router.push(`/vault/${record.id}`);
      }
    } catch (err) {
      // Server-side validation names the field (e.g. "record.title"); show it in place.
      const field = err instanceof ApiRequestError && typeof err.extra.field === "string" ? err.extra.field.replace(/^record\./, "") : null;
      if (field && document.getElementById(field)) {
        setErrors({ [field]: errorMessage(err) });
        document.getElementById(field)?.focus();
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} method="post" className="space-y-4" noValidate>
      {mode === "create" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Photo or PDF</CardTitle>
            <CardDescription>Optional. Photos are shrunk and stripped of location data before upload.</CardDescription>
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

      <Card>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <RequiredLegend className="sm:col-span-2" />
          <div className="space-y-2">
            <Label htmlFor="category">Category</Label>
            <select id="category" name="category" defaultValue={record?.category ?? defaultCategory ?? "IDENTITY"} className={selectClass}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label} ({CATEGORY_META[c].hint})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="title">
              Title
              {mode === "edit" && <RequiredMark />}
            </Label>
            <Input
              id="title"
              name="title"
              aria-required={mode === "edit"}
              maxLength={120}
              defaultValue={record?.title}
              placeholder="e.g. Driving licence"
              className="h-11 md:h-9"
              onChange={() => clearError("title")}
              {...inv("title")}
            />
            <FieldError id="title-error" message={errors.title} />
            {mode === "create" && !errors.title && (
              <p className="text-muted-foreground text-xs">Optional: leave blank to use the first secure number&apos;s label (or the file name).</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="issuer">Issuer / provider</Label>
            <Input id="issuer" name="issuer" maxLength={120} defaultValue={record?.issuer} placeholder="e.g. DMT" className="h-11 md:h-9" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tags">Tags</Label>
            <Input id="tags" name="tags" defaultValue={record?.tags.join(", ")} placeholder="comma, separated" className="h-11 md:h-9" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="issueDate">Issue date</Label>
            <Input id="issueDate" name="issueDate" type="date" defaultValue={record?.issueDate} className="h-11 md:h-9" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="expiryDate">Expiry date</Label>
            <Input
              id="expiryDate"
              name="expiryDate"
              type="date"
              defaultValue={record?.expiryDate}
              className="h-11 md:h-9"
              onChange={() => clearError("expiryDate")}
              {...inv("expiryDate")}
            />
            <FieldError id="expiryDate-error" message={errors.expiryDate} />
            <p className="text-muted-foreground text-xs">Reminders come 90, 30 and 7 days before, and on the day.</p>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" name="notes" rows={3} maxLength={5000} defaultValue={record?.notes} placeholder="Searchable notes. Don't put secret numbers here." />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="secureNotes">Secure notes (encrypted)</Label>
            <Textarea
              id="secureNotes"
              name="secureNotes"
              rows={2}
              maxLength={5000}
              placeholder={record?.hasSecureNotes ? "Leave empty to keep the current secure notes" : "Encrypted, never searchable"}
            />
            {record?.hasSecureNotes && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="clearSecureNotes" className={checkClass} /> Remove the current secure notes
              </label>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="pinned" defaultChecked={record?.pinned} className={checkClass} /> Show this record first in the Vault
          </label>
        </CardContent>
      </Card>

      {mode === "create" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Secure numbers</CardTitle>
            <CardDescription>Optional. Encrypted and masked. Pick a common label, or &quot;Custom label…&quot; to name it yourself. Never store full card numbers, CVVs, PINs or OTPs.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {fieldRows.map((i, idx) => (
              <div key={i} className="grid grid-cols-1 gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_1.4fr_auto]" data-testid="field-row">
                <div className="space-y-1">
                  <Label htmlFor={`field-${i}-label`} className="text-xs">
                    Label
                    <RequiredMark />
                  </Label>
                  <LabelPicker
                    id={`field-${i}-label`}
                    name={`field-${i}-label`}
                    ariaLabel={`Field ${idx + 1} label`}
                    invalid={Boolean(errors[`field-${i}-label`])}
                    describedBy={errors[`field-${i}-label`] ? `field-${i}-label-error` : undefined}
                    onEdit={() => clearError(`field-${i}-label`)}
                  />
                  <FieldError id={`field-${i}-label-error`} message={errors[`field-${i}-label`]} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`field-${i}-value`} className="text-xs">
                    Value
                    <RequiredMark />
                  </Label>
                  <Input
                    id={`field-${i}-value`}
                    name={`field-${i}-value`}
                    maxLength={500}
                    placeholder="The number or code"
                    autoComplete="off"
                    aria-label={`Field ${idx + 1} value`}
                    aria-required="true"
                    className="h-11 font-mono md:h-9"
                    onChange={() => clearError(`field-${i}-value`)}
                    {...inv(`field-${i}-value`)}
                  />
                  <FieldError id={`field-${i}-value-error`} message={errors[`field-${i}-value`]} />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 self-end md:size-9"
                  aria-label="Remove field"
                  onClick={() => setFieldRows((r) => r.filter((x) => x !== i))}
                >
                  <X />
                </Button>
                <div className="flex flex-wrap gap-4 text-sm sm:col-span-3">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name={`field-${i}-pinned`} className={checkClass} /> Pin to Home
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name={`field-${i}-requirePin`} className={checkClass} /> Ask for PIN every time
                  </label>
                </div>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setFieldRows((r) => [...r, (r.at(-1) ?? -1) + 1])}>
              <Plus />
              Add a secure number
            </Button>
          </CardContent>
        </Card>
      )}

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {/* On phones the actions stick just above the bottom nav so Save is always reachable. */}
      <div className="bg-background/95 sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 -mx-4 flex gap-2 border-t px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <Button type="submit" size="lg" className="h-12 flex-1 text-base sm:flex-none" disabled={!ready || busy}>
          {busy ? "Saving…" : mode === "create" ? "Save" : "Save changes"}
        </Button>
        <Button type="button" variant="outline" size="lg" className="h-12" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
      {confirmDialog}
      {storageDialog}
      {pendingLinks.dialog}
    </form>
  );
}
