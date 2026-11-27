"use client";

import { Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PinInput } from "@/components/pin-input";
import { Button } from "@/components/ui/button";
import { api, ApiRequestError } from "@/lib/api";

export function UnlockForm({ next, email }: { next: string; email: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Uncontrolled input: digits typed before hydration on a slow phone are kept.
  // The button enables once JS is ready, so the form never submits natively.
  const [ready, setReady] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(true);
    inputRef.current?.focus();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const pin = inputRef.current?.value ?? "";
    if (pin.length < 4 || busy) {
      setError("Enter your 4–6 digit PIN.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api("/api/unlock", { method: "POST", body: { pin }, redirectOnAuth: false });
      window.location.replace(next);
    } catch (err) {
      if (inputRef.current) inputRef.current.value = "";
      if (err instanceof ApiRequestError && err.code === "SIGNED_OUT") {
        window.location.replace("/login?error=state");
        return;
      }
      if (err instanceof ApiRequestError && err.code === "WRONG_PIN") {
        const left = Number(err.extra.attemptsLeft ?? 0);
        setError(`Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left before you're signed out.`);
      } else if (err instanceof ApiRequestError && err.code === "UNAUTHENTICATED") {
        window.location.replace("/login");
        return;
      } else {
        setError("Couldn't unlock. Check your connection and try again.");
      }
      inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.replace("/login");
  }

  return (
    <main className="pt-safe pb-safe flex min-h-dvh items-center justify-center px-6">
      <form onSubmit={submit} method="post" className="w-full max-w-xs space-y-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="bg-primary/10 text-primary flex size-14 items-center justify-center rounded-full">
            <Lock className="size-6" aria-hidden />
          </div>
          <h1 className="text-xl font-semibold">LifeVault is locked</h1>
          <p className="text-muted-foreground text-sm">Enter your PIN to continue.</p>
        </div>
        <label className="sr-only" htmlFor="pin">
          PIN
        </label>
        <PinInput id="pin" name="pin" ref={inputRef} aria-invalid={Boolean(error)} />
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={!ready || busy}>
          {busy ? "Unlocking…" : "Unlock"}
        </Button>
        <div className="text-muted-foreground text-xs">
          Signed in as {email}.{" "}
          <button type="button" onClick={signOut} className="text-foreground underline underline-offset-4">
            Sign out
          </button>
        </div>
      </form>
    </main>
  );
}
