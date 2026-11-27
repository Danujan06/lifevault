"use client";

import { Download, Share, SquarePlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const DISMISS_KEY = "lv.installHint.dismissed";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * iPhone Safari: explains Share → Add to Home Screen (Safari has no install prompt).
 * Chrome/Edge on Windows: offers the browser's own install prompt.
 */
export function InstallHint() {
  const [mode, setMode] = useState<"ios" | "prompt" | null>(null);
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (isStandalone() || localStorage.getItem(DISMISS_KEY) === "1") return;
    // Device detection only works in the browser, so this has to run after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isIos()) setMode("ios");
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
      setMode("prompt");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!mode) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setMode(null);
  };

  return (
    <div
      role="dialog"
      aria-label="Install LifeVault"
      className="bg-card text-card-foreground fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 rounded-xl border p-4 shadow-lg md:right-6 md:bottom-6 md:left-auto md:w-96"
    >
      <button type="button" onClick={dismiss} className="text-muted-foreground absolute top-3 right-3" aria-label="Dismiss">
        <X className="size-4" />
      </button>
      <p className="pr-6 text-sm font-semibold">Install LifeVault</p>
      {mode === "ios" ? (
        <p className="text-muted-foreground mt-1 text-sm">
          Tap <Share className="inline size-4 align-text-bottom" aria-label="Share" /> in Safari, then{" "}
          <span className="text-foreground font-medium">
            Add to Home Screen <SquarePlus className="inline size-4 align-text-bottom" aria-hidden />
          </span>
          . It opens full screen and, later, can send you reminders.
        </p>
      ) : (
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-muted-foreground text-sm">Open it like a normal app from your Start menu or taskbar.</p>
          <Button
            size="sm"
            onClick={async () => {
              await promptEvent?.prompt();
              setMode(null);
            }}
          >
            <Download />
            Install
          </Button>
        </div>
      )}
    </div>
  );
}
