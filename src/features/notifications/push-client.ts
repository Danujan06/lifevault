"use client";

import { api } from "@/lib/api";

/** Browser-side Web Push helpers shared by Settings and the background sync. */

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function base64UrlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return browser && os !== "iPhone" && os !== "iPad" ? `${os} · ${browser}` : os;
}

/** Same as the server's endpointFingerprint(): first 16 hex chars of SHA-256(endpoint). */
export async function endpointFingerprint(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

export async function swRegistration(): Promise<ServiceWorkerRegistration> {
  return (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/**
 * Subscribes this browser (creating a subscription if needed) and registers it with the server.
 * Call `Notification.requestPermission()` from a tap first; when permission is already granted
 * this also works without a tap, which is how the app re-registers itself on launch.
 */
export async function registerPush(): Promise<PushSubscription> {
  const { publicKey } = await api<{ publicKey: string | null }>("/api/push/key", { redirectOnAuth: false });
  if (!publicKey) throw new Error("Notifications aren't set up on the server yet");
  const reg = await swRegistration();
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) }));
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await api("/api/push/subscriptions", {
    method: "POST",
    body: { endpoint: json.endpoint, keys: json.keys, deviceLabel: deviceLabel() },
    redirectOnAuth: false,
  });
  localStorage.setItem(SYNC_KEY, `${await endpointFingerprint(json.endpoint)}:${new Date().toISOString().slice(0, 10)}`);
  return sub;
}

export const SYNC_KEY = "lv.push.synced";
