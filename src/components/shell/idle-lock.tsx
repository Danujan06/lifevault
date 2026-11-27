"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** How long the app may sit in the background (iPhone app switcher, minimised window) before it locks. */
export const BACKGROUND_GRACE_MS = 30_000;
const PING_EVERY_MS = 60_000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"] as const;

export function lockNow(currentPath?: string) {
  fetch("/api/lock", { method: "POST", keepalive: true, credentials: "same-origin" }).finally(() => {
    const next = currentPath && currentPath !== "/" ? `?next=${encodeURIComponent(currentPath)}` : "";
    window.location.replace(`/lock${next}`);
  });
}

/**
 * Client half of the PIN lock (the server enforces the same idle window via the unlock cookie):
 *  - locks after `idleMinutes` without input
 *  - locks when the app comes back after more than BACKGROUND_GRACE_MS in the background
 *  - pings the server while active so the unlock cookie keeps sliding forward
 */
export function IdleLock({ idleMinutes }: { idleMinutes: number }) {
  const pathname = usePathname();
  const lastActivity = useRef(0);
  const lastPing = useRef(0);
  const hiddenAt = useRef<number | null>(null);
  const pathRef = useRef(pathname);

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const idleMs = idleMinutes * 60_000;
    lastActivity.current = Date.now();
    lastPing.current = Date.now();
    const onActivity = () => {
      lastActivity.current = Date.now();
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
      } else if (hiddenAt.current !== null) {
        const away = Date.now() - hiddenAt.current;
        hiddenAt.current = null;
        if (away > BACKGROUND_GRACE_MS || Date.now() - lastActivity.current > idleMs) lockNow(pathRef.current);
      }
    };

    // iOS may freeze the page instead of firing visibilitychange; pagehide/pageshow cover that case.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) lockNow(pathRef.current);
    };

    const tick = window.setInterval(async () => {
      const now = Date.now();
      if (now - lastActivity.current > idleMs) {
        lockNow(pathRef.current);
        return;
      }
      if (now - lastPing.current > PING_EVERY_MS && lastActivity.current > lastPing.current) {
        lastPing.current = now;
        const res = await fetch("/api/session/ping", { method: "POST", credentials: "same-origin" }).catch(() => null);
        if (res && res.status === 423) lockNow(pathRef.current);
        if (res && res.status === 401) window.location.replace("/login");
      }
    }, 15_000);

    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearInterval(tick);
      ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity));
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [idleMinutes]);

  return null;
}
