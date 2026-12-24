"use client";

import { useEffect } from "react";
import { clearClipboardIfDue } from "@/lib/clipboard";

/**
 * Finishes clearing a copied secret when the user comes back to the app. Mounted at the root so it
 * also runs on the lock and sign-in pages, where auto-lock may have sent them meanwhile.
 */
export function ClipboardAutoClear() {
  useEffect(() => {
    const check = () => void clearClipboardIfDue();
    const retryOn = ["focus", "click", "keydown"] as const; // Safari and Firefox need the click or key press
    check();
    retryOn.forEach((ev) => window.addEventListener(ev, check));
    return () => retryOn.forEach((ev) => window.removeEventListener(ev, check));
  }, []);
  return null;
}
