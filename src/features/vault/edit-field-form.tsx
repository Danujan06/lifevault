"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FieldError, RequiredMark } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { errorMessage, vaultKeys, withConfirmation, type SecureFieldDTO } from "./api";
import { useWarningConfirm } from "./dialogs";
import { LabelPicker } from "./label-picker";

/**
 * Changes a secure number's label and/or value. The current value is never loaded into the form:
 * leaving it empty keeps it. PIN and pin-to-Home settings aren't touched.
 */
export function EditFieldForm({ field, onSaved, onCancel }: { field: SecureFieldDTO; onSaved: () => void; onCancel: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [labelError, setLabelError] = useState<string>();
  const { confirm, element } = useWarningConfirm();
  const labelId = `edit-${field.id}-label`;
  const valueId = `edit-${field.id}-value`;

  return (
    <form
      className="w-full space-y-3 rounded-lg border p-3"
      aria-label={`Edit ${field.label}`}
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const label = String(f.get("label") ?? "").trim();
        const value = String(f.get("value") ?? "").trim();
        if (!label) {
          setLabelError("Choose or type a label");
          document.getElementById(labelId)?.focus();
          return;
        }
        const changes = { ...(label !== field.label && { label }), ...(value && { value }) };
        if (!Object.keys(changes).length) return onCancel();
        setBusy(true);
        try {
          const res = await withConfirmation(
            (ack) => api(`/api/fields/${field.id}`, { method: "PUT", body: { ...changes, acknowledgeWarnings: ack } }),
            confirm,
          );
          if (res) {
            await qc.invalidateQueries({ queryKey: vaultKeys.all });
            toast.success(`${label} updated`);
            onSaved();
          }
        } catch (err) {
          toast.error(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={labelId} className="text-xs">
            Label
            <RequiredMark />
          </Label>
          <LabelPicker
            id={labelId}
            name="label"
            ariaLabel="Edit label"
            initial={field.label}
            invalid={Boolean(labelError)}
            describedBy={labelError ? `${labelId}-error` : undefined}
            onEdit={() => setLabelError(undefined)}
          />
          <FieldError id={`${labelId}-error`} message={labelError} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={valueId} className="text-xs">
            New value
          </Label>
          <Input
            id={valueId}
            name="value"
            autoFocus
            aria-describedby={`${valueId}-hint`}
            maxLength={500}
            autoComplete="off"
            className="h-11 font-mono md:h-9"
          />
          <p id={`${valueId}-hint`} className="text-muted-foreground text-xs">
            Leave empty to keep the current value.
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {element}
    </form>
  );
}
