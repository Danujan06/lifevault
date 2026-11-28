"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, Send, Share, SquarePlus, Trash2 } from "@/components/icons";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { isIos, isStandalone } from "@/components/shell/install-hint";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { formatIsoDate } from "@/lib/format";
import { errorMessage } from "@/features/vault/api";

export interface NotificationSettings {
  minimal: boolean;
  pushMode: "web-push" | "dry-run" | "none";
  devices: { id: string; label: string; lastSuccessAt: string; createdAt: string; service: string }[];
  todayCount: number;
  calendarFeed: { enabled: boolean; createdAt: string };
}

export const notifKey = ["notifications"] as const;

export function useNotificationSettings() {
  return useQuery({ queryKey: notifKey, queryFn: () => api<NotificationSettings>("/api/settings/notifications") });
}

function base64UrlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return browser && os !== "iPhone" && os !== "iPad" ? `${os} · ${browser}` : os;
}

type Env = { supported: boolean; ios: boolean; standalone: boolean; permission: NotificationPermission | "unsupported" };

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
}

/**
 * Web Push onboarding. iPhone: only the Home Screen app can receive push (iOS 16.4+), so plain
 * Safari gets the Add to Home Screen walkthrough first. Enabling must be a tap (browsers
 * refuse permission prompts that aren't).
 */
export function NotificationsCard() {
  const qc = useQueryClient();
  const { data } = useNotificationSettings();
  const [env, setEnv] = useState<Env | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    // Device capabilities are only known in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEnv({ supported, ios: isIos(), standalone: isStandalone(), permission: supported ? Notification.permission : "unsupported" });
    if (supported) {
      void navigator.serviceWorker
        .getRegistration("/")
        .then((r) => r?.pushManager.getSubscription())
        .then((s) => setSubscribed(Boolean(s)))
        .catch(() => undefined);
    }
  }, []);

  const refresh = () => qc.invalidateQueries({ queryKey: notifKey });

  async function enable() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      setEnv((e) => (e ? { ...e, permission } : e));
      if (permission !== "granted") {
        toast.error("Notifications are blocked. Allow them in the browser's site settings, then try again.");
        return;
      }
      const { publicKey } = await api<{ publicKey: string | null }>("/api/push/key");
      if (!publicKey) throw new Error("Notifications aren't set up on the server yet");
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await api("/api/push/subscriptions", { method: "POST", body: { endpoint: json.endpoint, keys: json.keys, deviceLabel: deviceLabel() } });
      setSubscribed(true);
      await refresh();
      toast.success("Notifications are on for this device");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
      if (sub) {
        await api("/api/push/subscriptions", { method: "DELETE", body: { endpoint: sub.endpoint } }).catch(() => undefined);
        await sub.unsubscribe();
      }
      setSubscribed(false);
      await refresh();
      toast.success("Notifications are off for this device");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    try {
      const r = await api<{ sent: number; failed: number }>("/api/push/test", { method: "POST" });
      toast.success(r.sent ? `Sent to ${r.sent} device${r.sent === 1 ? "" : "s"}` : "No device received it");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function removeDevice(id: string) {
    try {
      await api("/api/push/subscriptions", { method: "DELETE", body: { id } });
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function setMinimal(minimal: boolean) {
    try {
      await api("/api/settings/notifications", { method: "PUT", body: { minimal } });
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const off = data?.pushMode === "none";
  return (
    <Card data-testid="notifications-card">
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>One summary a day, around 08:00 Sri Lanka time, listing what&apos;s due, overdue or coming up.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {off && <p className="text-muted-foreground">Not set up on the server yet (the VAPID keys are missing). The calendar feed below still works.</p>}

        {env && !off && env.ios && !env.standalone && (
          <div className="bg-muted/50 space-y-2 rounded-lg p-3" data-testid="ios-walkthrough">
            <p className="font-medium">On iPhone, notifications only work from the Home Screen app</p>
            <ol className="text-muted-foreground list-decimal space-y-1 pl-5">
              <li>
                Tap <Share className="inline size-4" aria-label="Share" /> in Safari&apos;s toolbar.
              </li>
              <li>
                Choose <SquarePlus className="inline size-4" aria-hidden /> <strong>Add to Home Screen</strong>, then Add.
              </li>
              <li>Open LifeVault from the Home Screen, come back to Settings and tap Enable notifications.</li>
            </ol>
          </div>
        )}

        {env && !off && !env.supported && !(env.ios && !env.standalone) && <p className="text-muted-foreground">This browser can&apos;t receive notifications. Use the calendar feed instead.</p>}

        {env && !off && env.supported && (
          <div className="flex flex-wrap gap-2">
            {subscribed ? (
              <Button variant="outline" onClick={disable} disabled={busy}>
                <BellOff />
                Turn off on this device
              </Button>
            ) : (
              <Button onClick={enable} disabled={busy || env.permission === "denied"}>
                <Bell />
                Enable notifications
              </Button>
            )}
            <Button variant="outline" onClick={test} disabled={!data?.devices.length}>
              <Send />
              Send test notification
            </Button>
          </div>
        )}
        {env?.permission === "denied" && !off && <p className="text-destructive text-xs">Notifications are blocked for this site. Allow them in the browser&apos;s site settings.</p>}

        {data && data.devices.length > 0 && (
          <div>
            <p className="text-muted-foreground mb-1 text-xs font-medium">Devices receiving notifications</p>
            <ul className="divide-y" data-testid="push-devices">
              {data.devices.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    {d.label}
                    <span className="text-muted-foreground block text-xs">
                      Added {formatIsoDate(d.createdAt.slice(0, 10))}
                      {d.lastSuccessAt && ` · last sent ${formatIsoDate(d.lastSuccessAt.slice(0, 10))}`}
                    </span>
                  </span>
                  <Button variant="ghost" size="icon" className="size-9" onClick={() => removeDevice(d.id)} aria-label={`Remove ${d.label}`}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {data && (
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={data.minimal} onChange={(e) => setMinimal(e.target.checked)} className="accent-primary mt-0.5 size-4" />
            <span>
              Minimal notifications
              <span className="text-muted-foreground block text-xs">Show only a count (&ldquo;4 items need attention&rdquo;), no titles, and no amounts in the calendar feed.</span>
            </span>
          </label>
        )}
        {data && !off && <p className="text-muted-foreground text-xs">Today&apos;s summary would list {data.todayCount} item{data.todayCount === 1 ? "" : "s"}.</p>}
      </CardContent>
    </Card>
  );
}
