import "server-only";
import { hash, verify, type Algorithm } from "@node-rs/argon2";
import { getSetting, setSetting } from "@/server/settings";
import { getStore } from "@/server/store";
import { ConflictError } from "@/server/store/types";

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

export type UnlockResult =
  | { ok: true }
  /** Wrong PIN. `lockedOut`: it was the last allowed try and every session is now signed out. */
  | { ok: false; reason: "wrong"; lockedOut: boolean; attemptsLeft: number }
  /** This session was signed out elsewhere (a lockout or "sign out everywhere"). Nothing was checked. */
  | { ok: false; reason: "revoked" }
  /** Another attempt was being counted at the same moment. The PIN was not checked. */
  | { ok: false; reason: "retry" };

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

/** How many times one attempt re-reads after losing a race to another attempt (on another instance). */
const COUNT_TRIES = 2;

/**
 * Verifies a PIN typed by the user and counts it towards the lockout. After MAX_PIN_ATTEMPTS
 * failures every session is revoked by bumping the epoch.
 *
 * Race-safe against parallel guessing:
 *  - the failure count and session epoch are read fresh (never from the 30-second cache), so
 *    other server instances' failures and a lockout elsewhere are seen at once;
 *  - the attempt is counted BEFORE the PIN is checked, with a write that fails if the count row
 *    changed since that read; then it reads again, and after COUNT_TRIES lost races it gives up
 *    with "retry" without the PIN ever being checked;
 *  - a correct PIN clears the count afterwards.
 * `sessionEpoch` is the caller's session epoch: a session revoked elsewhere gets no attempts.
 */
export function attemptPin(pin: string, sessionEpoch: string): Promise<UnlockResult> {
  return oneAtATime(async () => {
    const store = await getStore();
    for (let i = 0; i < COUNT_TRIES; i++) {
      const settings = await store.list("settings", { fresh: true });
      const value = (key: string) => settings.find((r) => r.key === key)?.value ?? null;
      if ((value("session_epoch") ?? "0") !== sessionEpoch) return { ok: false, reason: "revoked" };

      const row = settings.find((r) => r.key === "pin_failed_count");
      if (!row) {
        // setPin always creates the row; it can only be missing after a hand edit of the sheet.
        // An insert can't be made conditional, so create it and count from the next read.
        await store.insert("settings", [{ key: "pin_failed_count", value: "0" }]);
        continue;
      }
      const failed = (Number(row.value) || 0) + 1;
      try {
        await store.update("settings", row.id, { value: String(failed) }, row.updated_at);
      } catch (err) {
        if (err instanceof ConflictError) continue; // another attempt counted first: read again
        throw err;
      }

      if (await pinMatches(pin, value("pin_hash"))) {
        await setSetting("pin_failed_count", "0");
        return { ok: true };
      }
      if (failed >= MAX_PIN_ATTEMPTS) {
        // Sign out first: if the reset below then fails, the sessions are still revoked
        // (the other way round, a failed revoke would leave a fresh count of 5 tries).
        await revokeAllSessions();
        await setSetting("pin_failed_count", "0");
        return { ok: false, reason: "wrong", lockedOut: true, attemptsLeft: 0 };
      }
      return { ok: false, reason: "wrong", lockedOut: false, attemptsLeft: MAX_PIN_ATTEMPTS - failed };
    }
    return { ok: false, reason: "retry" };
  });
}

export async function revokeAllSessions(): Promise<void> {
  const epoch = Number((await getSetting("session_epoch", { fresh: true })) ?? "0");
  await setSetting("session_epoch", String(epoch + 1));
}
