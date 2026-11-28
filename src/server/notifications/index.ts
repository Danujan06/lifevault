import "server-only";
import { todayIso } from "@/lib/format";
import { env, pushConfigured, pushDryRun } from "@/server/env";
import { getSetting } from "@/server/settings";
import { getStore } from "@/server/store";
import { DryRunSender, NoSender, WebPushSender, type PushPayload, type PushSender } from "./push";
import { createNotificationsService, type NotificationsService } from "./service";

const g = globalThis as unknown as { __lvDryRunPushes?: { endpoint: string; payload: PushPayload }[] };

/** Pushes recorded in dry-run mode (local dev / e2e only). */
export function dryRunPushes() {
  g.__lvDryRunPushes ??= [];
  return g.__lvDryRunPushes;
}

export function pushMode(): "web-push" | "dry-run" | "none" {
  if (pushDryRun()) return "dry-run";
  return pushConfigured() ? "web-push" : "none";
}

/** The browser needs this to subscribe; null when push isn't configured. */
export function vapidPublicKey(): string | null {
  if (pushDryRun()) return process.env.VAPID_PUBLIC_KEY || "BDryRunKeyForLocalDevelopmentOnly";
  return pushConfigured() ? process.env.VAPID_PUBLIC_KEY! : null;
}

function sender(origin: string): PushSender {
  const mode = pushMode();
  if (mode === "dry-run") return new DryRunSender(dryRunPushes());
  if (mode === "none") return new NoSender();
  const e = env();
  // The VAPID subject tells push services how to reach the operator. The app URL, not an
  // e-mail address, so no personal data is sent to Apple/Google/Microsoft.
  const subject = e.VAPID_SUBJECT || e.LV_APP_URL || origin;
  return new WebPushSender({ subject, publicKey: e.VAPID_PUBLIC_KEY!, privateKey: e.VAPID_PRIVATE_KEY! });
}

export async function minimalNotifications(): Promise<boolean> {
  return (await getSetting("minimal_notifications")) === "true";
}

export async function notifications(origin: string): Promise<NotificationsService> {
  return createNotificationsService({ store: await getStore(), sender: sender(origin), today: todayIso(), minimal: await minimalNotifications() });
}

/** The public origin to put in links (custom domain if configured). */
export function appOrigin(req: Request): string {
  return process.env.LV_APP_URL ? new URL(process.env.LV_APP_URL).origin : new URL(req.url).origin;
}
