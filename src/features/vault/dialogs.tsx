"use client";

import { AlertTriangle } from "@/components/icons";
import { useCallback, useRef, useState } from "react";
import { PinInput } from "@/components/pin-input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Promise-based confirmation for server warnings ("looks like a card number"). */
export function useWarningConfirm() {
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback(
    (w: string[]) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setWarnings(w);
      }),
    [],
  );

  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setWarnings(null);
  };

  const element = (
    <AlertDialog open={warnings !== null} onOpenChange={(open) => !open && close(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="text-warning size-5" /> Check before saving
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <ul className="list-disc space-y-1 pl-5 text-left">
              {warnings?.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => close(false)}>Go back and fix</AlertDialogCancel>
          <AlertDialogAction onClick={() => close(true)}>It&apos;s not that, save anyway</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { confirm, element };
}

/**
 * Asks for the PIN. `onSubmit` runs inside the submit event (a user gesture), which lets
 * callers write to the clipboard on iPhone. Return an error message to keep the dialog open.
 */
export function PinDialog({
  open,
  title,
  onOpenChange,
  onSubmit,
  description = "This value needs your PIN every time.",
}: {
  open: boolean;
  title: string;
  description?: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (pin: string) => Promise<string | null>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setError(null);
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-xs">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const pin = ref.current?.value ?? "";
            if (pin.length < 4) return setError("Enter your PIN");
            setBusy(true);
            const err = await onSubmit(pin);
            setBusy(false);
            if (err) {
              setError(err);
              if (ref.current) ref.current.value = "";
              ref.current?.focus();
            }
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <PinInput ref={ref} autoFocus aria-label="PIN" />
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Checking…" : "Continue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
