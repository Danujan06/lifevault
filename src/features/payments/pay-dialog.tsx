"use client";

import { useEffect, useState } from "react";
import { FieldError, RequiredLegend, RequiredMark } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatIsoDate, todayIso } from "@/lib/format";
import { prepareUpload } from "@/lib/image";
import { errorMessage, uploadAttachment, withConfirmation } from "@/features/vault/api";
import { FilePickers } from "@/features/vault/attachments";
import { useWarningConfirm } from "@/features/vault/dialogs";
import { LkrHint } from "@/features/fx/api";
import { dueAction, type DueItemDTO, type PaymentDTO } from "./api";

/** Records a payment (date, amount, note, optional proof photo) and closes the item. */
export function PayDialog({
  item,
  open,
  onOpenChange,
  onPaid,
}: {
  item: Pick<DueItemDTO, "id" | "title" | "dueDate" | "expectedAmount" | "currency" | "kind">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaid: () => void;
}) {
  const [errors, setErrors] = useState<{ amount?: string; paidOn?: string; form?: string }>({});
  const [proof, setProof] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  // Only to show "≈ LKR …" under a foreign-currency amount as you type.
  const [typed, setTyped] = useState(item.expectedAmount);
  const { confirm, element } = useWarningConfirm();

  useEffect(() => {
    if (open) {
      // Fresh form each time the dialog opens.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setErrors({});
      setProof(null);
      setTyped(item.expectedAmount);
    }
  }, [open, item.expectedAmount]);

  const confirmDebit = item.kind === "CONFIRM_DEBIT";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          noValidate
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const paidOn = String(f.get("paidOn") ?? "");
            const amount = String(f.get("amount") ?? "").trim().replace(/,/g, "");
            const note = String(f.get("note") ?? "");
            const found: typeof errors = {};
            if (!paidOn) found.paidOn = "Enter the date you paid";
            else if (paidOn > todayIso()) found.paidOn = "The payment date can't be in the future";
            if (!/^\d{1,12}(\.\d{1,2})?$/.test(amount)) found.amount = "Enter the amount, like 4500 or 4500.50";
            else if (Number(amount) <= 0) found.amount = "Enter the amount you paid";
            setErrors(found);
            if (found.paidOn || found.amount) return;
            setBusy(true);
            try {
              const res = await withConfirmation(
                (ack) => dueAction<{ payment: PaymentDTO }>(item.id, { action: "pay", paidOn, amount, note, acknowledgeWarnings: ack }),
                confirm,
              );
              if (!res) return;
              if (proof) {
                try {
                  await uploadAttachment(await prepareUpload(proof), res.payment.id, "PROOF", "payment");
                } catch (err) {
                  setErrors({ form: `Payment saved, but the proof didn't upload: ${errorMessage(err)}` });
                  onPaid();
                  return;
                }
              }
              onOpenChange(false);
              onPaid();
            } catch (err) {
              setErrors({ form: errorMessage(err) });
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{confirmDebit ? "Confirm the debit" : "Mark paid"}</DialogTitle>
            <DialogDescription>
              {item.title} · due {formatIsoDate(item.dueDate)}
            </DialogDescription>
          </DialogHeader>
          <RequiredLegend />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="paidOn">
                {confirmDebit ? "Debited on" : "Paid on"}
                <RequiredMark />
              </Label>
              <Input id="paidOn" name="paidOn" type="date" defaultValue={todayIso()} max={todayIso()} aria-required="true" aria-invalid={errors.paidOn ? true : undefined} className="h-11 md:h-9" />
              <FieldError id="paidOn-error" message={errors.paidOn} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="amount">
                Amount ({item.currency || "LKR"})
                <RequiredMark />
              </Label>
              <Input
                id="amount"
                name="amount"
                inputMode="decimal"
                defaultValue={item.expectedAmount}
                placeholder="4500"
                aria-required="true"
                aria-invalid={errors.amount ? true : undefined}
                aria-describedby={errors.amount ? "amount-error" : undefined}
                className="h-11 md:h-9"
                autoFocus={!item.expectedAmount}
                onChange={(e) => setTyped(e.target.value)}
              />
              <LkrHint amount={Number(typed.replace(/,/g, "")) || 0} currency={item.currency || "LKR"} className="text-muted-foreground block text-xs" />
              <FieldError id="amount-error" message={errors.amount} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="note">Note</Label>
            <Input id="note" name="note" maxLength={1000} placeholder="Reference number, branch…" className="h-11 md:h-9" />
          </div>
          <div className="space-y-2">
            <Label>Proof (optional)</Label>
            {proof ? (
              <p className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{proof.name}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setProof(null)}>
                  Remove
                </Button>
              </p>
            ) : (
              <FilePickers onFiles={(fs) => setProof(fs[0] ?? null)} compact />
            )}
          </div>
          {errors.form && (
            <p role="alert" className="text-destructive text-sm">
              {errors.form}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" className="h-11 w-full sm:w-auto" disabled={busy}>
              {busy ? "Saving…" : confirmDebit ? "Confirm" : "Mark paid"}
            </Button>
          </DialogFooter>
          {element}
        </form>
      </DialogContent>
    </Dialog>
  );
}
