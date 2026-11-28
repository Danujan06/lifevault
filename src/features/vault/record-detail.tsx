"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Eye, EyeOff, Pencil, Plus, Trash2 } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, RequiredLegend, RequiredMark } from "@/components/form-bits";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { formatIsoDate } from "@/lib/format";
import { CATEGORY_META } from "@/lib/vault-meta";
import { errorMessage, useVaultRecord, vaultKeys, withConfirmation } from "./api";
import { AttachmentGrid } from "./attachments";
import { useWarningConfirm } from "./dialogs";
import { ExpiryBadge } from "./expiry-badge";
import { LabelPicker } from "./label-picker";
import { SecureFieldRow } from "./secure-field-row";

export function RecordDetail({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data, isLoading, error } = useVaultRecord(id);

  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (error || !data) {
    return (
      <div className="space-y-3">
        <p className="text-destructive text-sm">This record doesn&apos;t exist or couldn&apos;t be loaded.</p>
        <Button asChild variant="outline">
          <Link href="/vault">Back to Vault</Link>
        </Button>
      </div>
    );
  }

  const { record, fields, attachments } = data;
  const meta = CATEGORY_META[record.category];
  const Icon = meta.icon;

  async function remove() {
    if (!confirm(`Delete "${record.title}" with its secure numbers and files? Files go to your Drive trash for 30 days.`)) return;
    try {
      await api(`/api/vault/${id}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: vaultKeys.all });
      toast.success("Deleted");
      router.push("/vault");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <Link href="/vault" className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Vault
      </Link>

      <div className="flex items-start gap-3">
        <div className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-xl">
          <Icon className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{record.title}</h1>
          <p className="text-muted-foreground text-sm">
            {meta.label}
            {record.issuer && ` · ${record.issuer}`}
          </p>
        </div>
        <div className="flex gap-1">
          <Button asChild variant="outline" size="icon" className="size-11 md:size-9" aria-label="Edit">
            <Link href={`/vault/${id}/edit`}>
              <Pencil />
            </Link>
          </Button>
          <Button variant="outline" size="icon" className="text-destructive size-11 md:size-9" onClick={remove} aria-label="Delete">
            <Trash2 />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Secure numbers</CardTitle>
          </CardHeader>
          <CardContent>
            {fields.length > 0 && (
              <ul className="divide-y">
                {fields.map((f) => (
                  <SecureFieldRow key={f.id} field={f} />
                ))}
              </ul>
            )}
            <AddFieldForm recordId={id} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              {record.issueDate && (
                <>
                  <dt className="text-muted-foreground">Issued</dt>
                  <dd>{formatIsoDate(record.issueDate)}</dd>
                </>
              )}
              {record.expiryDate && (
                <>
                  <dt className="text-muted-foreground">Expires</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    {formatIsoDate(record.expiryDate)} <ExpiryBadge iso={record.expiryDate} />
                  </dd>
                </>
              )}
              {record.tags.length > 0 && (
                <>
                  <dt className="text-muted-foreground">Tags</dt>
                  <dd className="flex flex-wrap gap-1">
                    {record.tags.map((t) => (
                      <Badge key={t} variant="secondary">
                        {t}
                      </Badge>
                    ))}
                  </dd>
                </>
              )}
            </dl>
            {record.notes && <p className="whitespace-pre-wrap">{record.notes}</p>}
            {record.hasSecureNotes && <SecureNotes recordId={id} />}
            {!record.issueDate && !record.expiryDate && !record.tags.length && !record.notes && !record.hasSecureNotes && (
              <p className="text-muted-foreground">No extra details.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Files</CardTitle>
        </CardHeader>
        <CardContent>
          <AttachmentGrid ownerId={id} attachments={attachments} />
        </CardContent>
      </Card>
    </div>
  );
}

function SecureNotes({ recordId }: { recordId: string }) {
  const [value, setValue] = useState<string | null>(null);
  return (
    <div className="bg-muted/50 rounded-lg p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs font-medium">Secure notes</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            if (value !== null) return setValue(null);
            try {
              const res = await api<{ value: string }>(`/api/vault/${recordId}/secure-notes`, { method: "POST", body: { purpose: "reveal" } });
              setValue(res.value);
            } catch (err) {
              toast.error(errorMessage(err));
            }
          }}
        >
          {value !== null ? <EyeOff /> : <Eye />}
          {value !== null ? "Hide" : "Show"}
        </Button>
      </div>
      {value !== null && <p className="mt-1 whitespace-pre-wrap">{value}</p>}
    </div>
  );
}

function AddFieldForm({ recordId }: { recordId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ label?: string; value?: string }>({});
  const [formKey, setFormKey] = useState(0);
  const { confirm, element } = useWarningConfirm();

  if (!open) {
    return (
      <Button variant="outline" size="sm" className="mt-3" onClick={() => setOpen(true)}>
        <Plus />
        Add a secure number
      </Button>
    );
  }

  return (
    <form
      key={formKey}
      className="mt-3 space-y-3 rounded-lg border p-3"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const body = {
          label: String(f.get("label") ?? "").trim(),
          value: String(f.get("value") ?? "").trim(),
          pinned: f.get("pinned") === "on",
          requirePin: f.get("requirePin") === "on",
        };
        const found = {
          label: body.label ? undefined : "Choose or type a label",
          value: body.value ? undefined : "Enter the value",
        };
        setErrors(found);
        if (found.label || found.value) {
          document.getElementById(found.label ? "new-field-label" : "new-field-value")?.focus();
          return;
        }
        setBusy(true);
        try {
          const res = await withConfirmation(
            (ack) => api(`/api/vault/${recordId}/fields`, { method: "POST", body: { ...body, acknowledgeWarnings: ack } }),
            confirm,
          );
          if (res) {
            await qc.invalidateQueries({ queryKey: vaultKeys.all });
            toast.success(`${body.label} saved`);
            setFormKey((k) => k + 1);
            setOpen(false);
          }
        } catch (err) {
          toast.error(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <RequiredLegend />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="new-field-label" className="text-xs">
            Label
            <RequiredMark />
          </Label>
          <LabelPicker
            id="new-field-label"
            name="label"
            ariaLabel="Label"
            invalid={Boolean(errors.label)}
            describedBy={errors.label ? "new-field-label-error" : undefined}
            onEdit={() => setErrors((e) => ({ ...e, label: undefined }))}
          />
          <FieldError id="new-field-label-error" message={errors.label} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="new-field-value" className="text-xs">
            Value
            <RequiredMark />
          </Label>
          <Input
            id="new-field-value"
            name="value"
            placeholder="The number or code"
            aria-label="Value"
            aria-required="true"
            aria-invalid={errors.value ? true : undefined}
            aria-describedby={errors.value ? "new-field-value-error" : undefined}
            maxLength={500}
            autoComplete="off"
            className="h-11 font-mono md:h-9"
            onChange={() => setErrors((e) => ({ ...e, value: undefined }))}
          />
          <FieldError id="new-field-value-error" message={errors.value} />
        </div>
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="pinned" className="accent-primary size-4" /> Pin to Home
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="requirePin" className="accent-primary size-4" /> Ask for PIN every time
        </label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => (setErrors({}), setOpen(false))}>
          Cancel
        </Button>
      </div>
      {element}
    </form>
  );
}
