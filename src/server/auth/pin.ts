import "server-only";
import { hash, verify, type Algorithm } from "@node-rs/argon2";
import { getSetting, setSetting } from "@/server/settings";
import { getStore } from "@/server/store";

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

/**
 * Compares a PIN with the stored hash. Does NOT count towards the lockout: every PIN typed by a
 * person must go through attemptPin instead, or that endpoint becomes a way to guess the PIN.
 */
async function pinMatches(pin: string, stored: string | null): Promise<boolean> {
  if (!stored || !PIN_RE.test(pin)) return false;
  try {
    return await verify(stored, pin);
  } catch {
    return false;
  }
}

export type UnlockResult = { ok: true } | { ok: false; lockedOut: boolean; attemptsLeft: number };

/**
 * Attempts on this server instance run one at a time, so a burst of parallel guesses can't all
 * read the same failure count before any of them writes it.
 */
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Verifies a PIN typed by the user and counts it towards the lockout. After MAX_PIN_ATTEMPTS
 * failures every session is revoked by bumping the epoch.
 *
 * Race-safe against parallel guessing:
 *  - the failure count and session epoch are read fresh (never from the 30-second cache), so
 *    other server instances' failures and a lockout elsewhere are seen at once;
 *  - the attempt is counted BEFORE the PIN is checked, and the write is conditional on the row
 *    not having changed since that read: if another attempt got in between (on another
 *    instance), this one fails with ConflictError without the PIN ever being checked;
 *  - a correct PIN clears the count afterwards.
 * `sessionEpoch` is the caller's session epoch: a session revoked elsewhere gets no attempts.
 */
export function attemptPin(pin: string, sessionEpoch: string): Promise<UnlockResult> {
  return oneAtATime(async () => {
    const store = await getStore();
    const settings = await store.list("settings", { fresh: true });
    const value = (key: string) => settings.find((r) => r.key === key)?.value ?? null;
    if ((value("session_epoch") ?? "0") !== sessionEpoch) return { ok: false, lockedOut: true, attemptsLeft: 0 };

    const row = settings.find((r) => r.key === "pin_failed_count");
    const failed = (Number(row?.value ?? "0") || 0) + 1;
    // Throws ConflictError if the row changed since the read above: the PIN is then not checked.
    if (row) await store.update("settings", row.id, { value: String(failed) }, row.updated_at);
    else await store.insert("settings", [{ key: "pin_failed_count", value: String(failed) }]);

    if (await pinMatches(pin, value("pin_hash"))) {
      await setSetting("pin_failed_count", "0");
      return { ok: true };
    }
    if (failed >= MAX_PIN_ATTEMPTS) {
      await setSetting("pin_failed_count", "0");
      await revokeAllSessions();
      return { ok: false, lockedOut: true, attemptsLeft: 0 };
    }
    return { ok: false, lockedOut: false, attemptsLeft: MAX_PIN_ATTEMPTS - failed };
  });
}

export async function revokeAllSessions(): Promise<void> {
  const epoch = Number((await getSetting("session_epoch", { fresh: true })) ?? "0");
  await setSetting("session_epoch", String(epoch + 1));
}
