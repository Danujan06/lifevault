import "server-only";
import { hash, verify, type Algorithm } from "@node-rs/argon2";
import { getSetting, setSetting } from "@/server/settings";

export const PIN_RE = /^\d{4,6}$/;
export const MAX_PIN_ATTEMPTS = 5;

// OWASP-recommended Argon2id parameters (19 MiB, 2 iterations).
// Algorithm.Argon2id === 2 (const enums can't be imported under isolatedModules).
const ARGON = { algorithm: 2 as Algorithm, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export async function hashPin(pin: string): Promise<string> {
  return hash(pin, ARGON);
}

export async function isPinSet(): Promise<boolean> {
  return Boolean(await getSetting("pin_hash"));
}

export async function setPin(pin: string): Promise<void> {
  if (!PIN_RE.test(pin)) throw new Error("PIN must be 4-6 digits");
  await setSetting("pin_hash", await hashPin(pin));
  await setSetting("pin_failed_count", "0");
}

export async function checkPin(pin: string): Promise<boolean> {
  const stored = await getSetting("pin_hash");
  if (!stored || !PIN_RE.test(pin)) return false;
  try {
    return await verify(stored, pin);
  } catch {
    return false;
  }
}

export type UnlockResult = { ok: true } | { ok: false; lockedOut: boolean; attemptsLeft: number };

/**
 * Verifies a PIN and tracks failures in the settings tab (persistent across serverless
 * instances). After MAX_PIN_ATTEMPTS failures every session is revoked by bumping the epoch.
 */
export async function attemptPin(pin: string): Promise<UnlockResult> {
  if (await checkPin(pin)) {
    await setSetting("pin_failed_count", "0");
    return { ok: true };
  }
  const failed = Number((await getSetting("pin_failed_count")) ?? "0") + 1;
  if (failed >= MAX_PIN_ATTEMPTS) {
    await setSetting("pin_failed_count", "0");
    await revokeAllSessions();
    return { ok: false, lockedOut: true, attemptsLeft: 0 };
  }
  await setSetting("pin_failed_count", String(failed));
  return { ok: false, lockedOut: false, attemptsLeft: MAX_PIN_ATTEMPTS - failed };
}

export async function revokeAllSessions(): Promise<void> {
  const epoch = Number((await getSetting("session_epoch")) ?? "0");
  await setSetting("session_epoch", String(epoch + 1));
}
