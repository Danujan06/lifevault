"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell, X } from "@/components/icons";
import { isIos, isStandalone } from "@/components/shell/install-hint";
import { Button } from "@/components/ui/button";
import { currentSubscription, endpointFingerprint, pushSupported, registerPush, SYNC_KEY } from "./push-client";

const PROMPT_DISMISSED = "lv.push.prompt.dismissed";
const PROMPT_AGAIN_AFTER_DAYS = 7;

/**
 * Runs once per app launch (the shell mounts on every full page load):
 *  - permission granted: makes sure this browser has a subscription and the server knows it
 *    (at most once a day, or immediately if the subscription changed). This repairs the case
 *    where the iPhone Home Screen app was removed and re-added and the server kept the old,
 *    dead subscription.
 *  - iPhone Home Screen app that never turned notifications on: shows a small prompt, since
 *    turning them on needs a tap.
 */
export function PushSync() {
  const [prompt, setPrompt] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !pushSupported()) return;
    let cancelled = false;
    (async () => {
      if (Notification.permission === "granted") {
        try {
          const sub = await currentSubscription();
          const today = new Date().toISOString().slice(0, 10);
          const synced = localStorage.getItem(SYNC_KEY) ?? "";
          if (sub && synced === `${await endpointFingerprint(sub.endpoint)}:${today}`) return;
          await registerPush();
        } catch {
          // Best effort: Settings shows the state and lets the user retry.
        }
        return;
      }
      if (Notification.permission === "default" && isIos() && isStandalone()) {
        const dismissed = Number(localStorage.getItem(PROMPT_DISMISSED) ?? "0");
        if (Date.now() - dismissed > PROMPT_AGAIN_AFTER_DAYS * 86_400_000 && !cancelled) setPrompt(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!prompt) return null;

  async function turnOn() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.error("Notifications are off. You can allow them later in iPhone Settings → Notifications → LifeVault.");
        setPrompt(false);
        return;
      }
      await registerPush();
      toast.success("Notifications are on. The daily summary arrives between 08:00 and 09:00.");
      setPrompt(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't turn on notifications");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Turn on notifications"
      className="bg-card text-card-foreground fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 rounded-xl border p-4 shadow-lg"
      data-testid="push-prompt"
    >
      <button
        type="button"
        onClick={() => {
          localStorage.setItem(PROMPT_DISMISSED, String(Date.now()));
          setPrompt(false);
        }}
        className="text-muted-foreground absolute top-3 right-3"
        aria-label="Not now"
      >
        <X className="size-4" />
      </button>
      <p className="pr-6 text-sm font-semibold">Get your daily reminders</p>
      <p className="text-muted-foreground mt-1 text-sm">Notifications are off for this Home Screen app. Turn them on to get one summary each morning.</p>
      <Button className="mt-3 w-full" onClick={turnOn} disabled={busy}>
        <Bell />
        Turn on notifications
      </Button>
    </div>
  );
}
