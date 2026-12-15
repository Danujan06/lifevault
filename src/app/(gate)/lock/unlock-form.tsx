"use client";

import { Lock, ScanFace } from "@/components/icons";
import { useEffect, useRef, useState } from "react";
import { PinInput } from "@/components/pin-input";
import { Button } from "@/components/ui/button";
import { api, ApiRequestError } from "@/lib/api";
import { clearAllDrafts } from "@/lib/use-form-draft";
import { biometricName, forgetDevicePasskey, hasDevicePasskey, prepareUnlock, unlockWithFaceId, type AuthOptions } from "@/lib/passkey";

export function UnlockForm({ next, email, faceId }: { next: string; email: string; faceId: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Uncontrolled input: digits typed before hydration on a slow phone are kept.
  // The button enables once JS is ready, so the form never submits natively.
  const [ready, setReady] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Face ID is offered only on the device it was added on (and only if the server still has it).
  const [bio, setBio] = useState<string | null>(null);
  /**
   * The challenge, fetched as soon as the lock screen opens. On iPhone a website can't skip
   * Apple's "Use Passkey" confirmation sheet (only App Store apps get a bare Face ID prompt), so
   * the sheet is opened straight away: one tap on "Use Passkey" and Face ID runs. If it's
   * dismissed, the button below asks again, using a ready challenge so nothing waits.
   */
  const challenge = useRef<AuthOptions | null>(null);
  const pending = useRef<Promise<AuthOptions> | null>(null);
  const autoTried = useRef(false);

  function fetchChallenge() {
    challenge.current = null;
    pending.current = prepareUnlock();
    pending.current.then(
      (o) => (challenge.current = o),
      (err) => {
        if (err instanceof ApiRequestError && err.code === "NOT_FOUND") {
          forgetDevicePasskey();
          setBio(null);
        }
      },
    );
  }

  async function faceIdUnlock(auto = false) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Normally ready: request Face ID right inside the tap. Only if the network was slow do we
      // wait (and iOS may then show its confirmation sheet once).
      const opts = challenge.current ?? (await (pending.current ?? prepareUnlock()));
      challenge.current = null;
      await unlockWithFaceId(opts);
      window.location.replace(next);
    } catch (err) {
      if (err instanceof ApiRequestError && (err.code === "UNAUTHENTICATED" || err.code === "SIGNED_OUT")) {
        window.location.replace("/login");
        return;
      }
      // Cancelled: quietly stay on the lock screen. Anything else: say so and offer the PIN.
      const cancelled = err instanceof Error && (err.name === "NotAllowedError" || err.name === "AbortError");
      // (An automatic attempt the browser refused or the user dismissed stays silent.)
      if (!cancelled && !auto) setError(`${biometricName()} didn't work. Try again or enter your PIN.`);
      if (err instanceof ApiRequestError && err.code === "NOT_FOUND") {
        forgetDevicePasskey();
        setBio(null);
      } else if (hasDevicePasskey()) {
        fetchChallenge(); // each challenge works once
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(true);
    if (faceId && hasDevicePasskey()) {
      setBio(biometricName());
      fetchChallenge();
      // Open the passkey sheet right away, once, while the app is on screen.
      if (!autoTried.current && document.visibilityState === "visible") {
        autoTried.current = true;
        void faceIdUnlock(true);
      }
    } else {
      if (!faceId) forgetDevicePasskey();
      inputRef.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    clearAllDrafts();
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
          <p className="text-muted-foreground text-sm">{bio ? `Use ${bio} or enter your PIN.` : "Enter your PIN to continue."}</p>
        </div>
        {bio && (
          <>
            {/* One tap goes straight to the Face ID scan (see faceIdUnlock). */}
            <Button type="button" size="lg" className="h-14 w-full text-base" disabled={busy} onClick={() => faceIdUnlock()} data-testid="faceid-unlock">
              <ScanFace className="size-6" />
              Unlock with {bio}
            </Button>
            <p className="text-muted-foreground text-xs">or use your PIN</p>
          </>
        )}
        <label className="sr-only" htmlFor="pin">
          PIN
        </label>
        <PinInput id="pin" name="pin" ref={inputRef} aria-invalid={Boolean(error)} />
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" variant={bio ? "outline" : "default"} className="h-12 w-full text-base" disabled={!ready || busy}>
          {busy ? "Unlocking…" : bio ? "Unlock with PIN" : "Unlock"}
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
