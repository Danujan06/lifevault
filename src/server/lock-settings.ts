import "server-only";
import { z } from "zod";
import { env } from "@/server/env";
import { getSetting, setSetting } from "@/server/settings";

/**
 * Auto-lock, set separately for phones and computers (Settings → Auto-lock):
 *  - idleMinutes: lock after this long without a tap or key press (enforced by the server too,
 *    through the unlock cookie's lifetime)
 *  - awaySeconds: lock when you come back after leaving the app this long; -1 = never
 *    (only the idle time applies), 0 = as soon as you leave
 */
export const IDLE_CHOICES = [1, 2, 5, 10, 15, 30, 60] as const;
export const AWAY_CHOICES = [0, 30, 60, 300, 900, -1] as const;

const profile = z.object({
  idleMinutes: z.number().int().refine((v) => (IDLE_CHOICES as readonly number[]).includes(v), "Pick one of the listed times"),
  awaySeconds: z.number().int().refine((v) => (AWAY_CHOICES as readonly number[]).includes(v), "Pick one of the listed times"),
});
export const lockSettingsInput = z.object({ phone: profile, computer: profile });

export type LockProfile = z.infer<typeof profile>;
export type LockSettings = z.infer<typeof lockSettingsInput>;
export type DeviceKind = keyof LockSettings;

export function defaultLockSettings(): LockSettings {
  const idle = env().LV_PIN_IDLE_MINUTES;
  const idleMinutes = (IDLE_CHOICES as readonly number[]).includes(idle) ? idle : 5;
  return { phone: { idleMinutes, awaySeconds: 30 }, computer: { idleMinutes, awaySeconds: 30 } };
}

/** Phones and tablets that say so. (iPads asking for the desktop site count as computers.) */
export function deviceKind(userAgent: string | null | undefined): DeviceKind {
  return /iPhone|iPad|iPod|Android|Mobile/i.test(userAgent ?? "") ? "phone" : "computer";
}

export async function getLockSettings(): Promise<LockSettings> {
  const raw = await getSetting("lock_settings");
  const fallback = defaultLockSettings();
  if (!raw) return fallback;
  try {
    const parsed = lockSettingsInput.partial().safeParse(JSON.parse(raw));
    return parsed.success ? { ...fallback, ...parsed.data } : fallback;
  } catch {
    return fallback;
  }
}

export async function setLockSettings(s: LockSettings): Promise<void> {
  await setSetting("lock_settings", JSON.stringify(lockSettingsInput.parse(s)));
}

export async function lockProfileFor(userAgent: string | null | undefined): Promise<LockProfile> {
  return (await getLockSettings())[deviceKind(userAgent)];
}
