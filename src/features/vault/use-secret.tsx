"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiRequestError } from "@/lib/api";
import { copySecret } from "@/lib/clipboard";
import { confirmWithFaceId, hasDevicePasskey, isCancelled } from "@/lib/passkey";
import { revealField, type RevealAuth } from "./api";
import { PinDialog } from "./dialogs";

export const REVEAL_SECONDS = 30;

export function pinError(err: unknown): string | null {
  if (err instanceof ApiRequestError) {
    if (err.code === "SIGNED_OUT") {
      window.location.replace("/login");
      return "Signed out";
    }
    if (err.code === "WRONG_PIN") {
      const left = Number(err.extra.attemptsLeft ?? 0);
      return `Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left before you're signed out.`;
    }
    return err.message;
  }
  return "Couldn't get the value. Check your connection.";
}

/**
 * Reveal (auto-hides after 30 s) and copy for one secure field. A field marked "Ask for PIN"
 * first asks for Face ID on a phone where it's set up (Apple's passkey sheet on iPhone, then
 * the scan); if that's cancelled or fails, the PIN box appears as before.
 */
export function useSecret(field: { id: string; label: string; requirePin: boolean }) {
  const [value, setValue] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [pinFor, setPinFor] = useState<"reveal" | "copy" | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearInterval(timer.current), []);

  function show(v: string) {
    setValue(v);
    setSecondsLeft(REVEAL_SECONDS);
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(timer.current);
          setValue(null);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }

  function hide() {
    window.clearInterval(timer.current);
    setValue(null);
    setSecondsLeft(0);
  }

  /** `auth` may be a promise (Face ID): the clipboard write still starts inside the tap. */
  async function doCopy(auth?: string | RevealAuth | (() => Promise<RevealAuth>)) {
    const { autoClear } = await copySecret(async () => revealField(field.id, "copy", typeof auth === "function" ? await auth() : auth));
    toast.success(`${field.label} copied`, {
      description: autoClear ? "The clipboard is cleared after 60 seconds." : undefined,
    });
  }

  async function reveal() {
    if (value) return hide();
    if (field.requirePin && hasDevicePasskey()) {
      try {
        show(await revealField(field.id, "reveal", { passkey: await confirmWithFaceId() }));
      } catch (err) {
        if (!isCancelled(err)) toast.error("Face ID didn't work. Enter your PIN.");
        setPinFor("reveal");
      }
      return;
    }
    if (field.requirePin) return setPinFor("reveal");
    try {
      show(await revealField(field.id, "reveal"));
    } catch (err) {
      toast.error(pinError(err) ?? "Couldn't reveal");
    }
  }

  async function copy() {
    if (field.requirePin && hasDevicePasskey()) {
      try {
        await doCopy(async () => ({ passkey: await confirmWithFaceId() }));
      } catch (err) {
        if (!isCancelled(err)) toast.error("Face ID didn't work. Enter your PIN.");
        setPinFor("copy");
      }
      return;
    }
    if (field.requirePin) return setPinFor("copy");
    try {
      await doCopy();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Couldn't copy. Your browser may have blocked clipboard access.");
    }
  }

  const dialog = (
    <PinDialog
      open={pinFor !== null}
      title={pinFor === "copy" ? `Copy ${field.label}` : `Show ${field.label}`}
      onOpenChange={(o) => !o && setPinFor(null)}
      onSubmit={async (pin) => {
        try {
          if (pinFor === "copy") await doCopy(pin);
          else show(await revealField(field.id, "reveal", pin));
          setPinFor(null);
          return null;
        } catch (err) {
          return pinError(err);
        }
      }}
    />
  );

  return { value, secondsLeft, reveal, copy, hide, dialog };
}
