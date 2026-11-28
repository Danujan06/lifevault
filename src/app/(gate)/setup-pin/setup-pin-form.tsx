"use client";

import { KeyRound } from "@/components/icons";
import { useEffect, useState } from "react";
import { RequiredMark } from "@/components/form-bits";
import { PinInput } from "@/components/pin-input";
import { Button } from "@/components/ui/button";
import { api, ApiRequestError } from "@/lib/api";

export function SetupPinForm() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Inputs are uncontrolled so digits typed before hydration aren't lost on a slow phone;
  // the button only enables once JS is ready, so the form never submits natively.
  const [ready, setReady] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setReady(true), []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const pin = String(form.get("pin") ?? "");
    const confirm = String(form.get("confirm") ?? "");
    if (!/^\d{4,6}$/.test(pin)) return setError("Use 4 to 6 digits.");
    if (pin !== confirm) return setError("The two PINs don't match.");
    setBusy(true);
    setError(null);
    try {
      await api("/api/pin", { method: "PUT", body: { pin } });
      window.location.replace("/");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Couldn't save the PIN. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="pt-safe pb-safe flex min-h-dvh items-center justify-center px-6">
      <form onSubmit={submit} method="post" className="w-full max-w-xs space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="bg-primary/10 text-primary flex size-14 items-center justify-center rounded-full">
            <KeyRound className="size-6" aria-hidden />
          </div>
          <h1 className="text-xl font-semibold">Set a quick-unlock PIN</h1>
          <p className="text-muted-foreground text-sm">
            LifeVault locks itself when you&apos;re idle or switch away. The PIN unlocks it quickly. Five wrong tries sign you out.
          </p>
        </div>
        <div className="space-y-2">
          <label htmlFor="pin" className="text-sm font-medium">
            New PIN (4–6 digits)
            <RequiredMark />
          </label>
          <PinInput id="pin" name="pin" autoFocus />
        </div>
        <div className="space-y-2">
          <label htmlFor="confirm" className="text-sm font-medium">
            Repeat PIN
            <RequiredMark />
          </label>
          <PinInput id="confirm" name="confirm" />
        </div>
        {error && (
          <p role="alert" className="text-destructive text-center text-sm">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={!ready || busy}>
          {busy ? "Saving…" : "Save PIN"}
        </Button>
      </form>
    </main>
  );
}
