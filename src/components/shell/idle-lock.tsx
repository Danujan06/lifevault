"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** Ping at most every minute, and at least three times per idle period (the server slides the unlock cookie after a third of it). */
const pingEveryMs = (idleMs: number) => Math.min(60_000, idleMs / 3);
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
 *  - locks when the app comes back after more than `awaySeconds` in the background
 *    (0 = as soon as it's left, -1 = never; only the idle time applies)
 * Both come from Settings → Auto-lock, separately for phones and computers.
 *  - pings the server while active so the unlock cookie keeps sliding forward
 */
export function IdleLock({ idleMinutes, awaySeconds }: { idleMinutes: number; awaySeconds: number }) {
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
        const tooLongAway = awaySeconds >= 0 && away > awaySeconds * 1000;
        if (tooLongAway || Date.now() - lastActivity.current > idleMs) lockNow(pathRef.current);
      }
    };

    // iOS may freeze the page instead of firing visibilitychange; pagehide/pageshow cover that case.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && awaySeconds >= 0) lockNow(pathRef.current);
    };

    const tick = window.setInterval(async () => {
      const now = Date.now();
      if (now - lastActivity.current > idleMs) {
        lockNow(pathRef.current);
        return;
      }
      if (now - lastPing.current > pingEveryMs(idleMs) && lastActivity.current > lastPing.current) {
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
  }, [idleMinutes, awaySeconds]);

  return null;
}
