"use client";

import { useEffect } from "react";

/** Registers the shell-only service worker in production builds. */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Not fatal: the app works without offline support.
    });
  }, []);
  return null;
}
