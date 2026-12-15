import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom, type AuditAction, type AuditContext } from "@/server/audit";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { verifyPasskey } from "@/server/auth/passkeys";
import { attemptPin, type UnlockResult } from "@/server/auth/pin";
import { authState, clearAll } from "@/server/auth/session";
import { ApiError, jsonError, readJson } from "@/server/http";

export const revealBody = z.object({
  pin: z.string().max(12).optional(),
  /** A Face ID answer to a "confirm" challenge, instead of the PIN. */
  passkey: z.looseObject({ id: z.string(), type: z.string() }).optional(),
  purpose: z.enum(["reveal", "copy"]).default("reveal"),
});

export interface PinGateOptions {
  /** Shown when no PIN was sent. */
  missingPinMessage?: string;
  /** Shown for a wrong PIN. */
  wrongPinMessage?: string;
  /** A Face ID answer to a "confirm" challenge, accepted instead of the PIN. */
  passkey?: unknown;
  /** Audit row for a refused PIN or Face ID answer (default: a denied secret reveal). */
  deniedAction?: AuditAction;
  /** What the audit row is about (default: "secure_field"). */
  entityType?: string;
}

/**
 * Shared PIN gate for revealing secrets, and for anything else that asks for the PIN again
 * (changing the PIN, adding Face ID). Every PIN typed by a person must go through here or
 * through the lock screen, so no endpoint can be used to guess it without hitting the
 * 5-try lockout.
 *
 * A Face ID answer to a fresh "confirm" challenge (bound to this session) is accepted instead
 * of the PIN; a failed one is refused but doesn't count towards the lockout (it can't be guessed).
 * Returns a Response to send instead (wrong PIN / signed out), or null when allowed.
 */
export async function pinGate(req: NextRequest, requirePin: boolean, pin: string | undefined, entityId: string, opts: PinGateOptions = {}) {
  if (!requirePin) return null;
  const ctx = auditContextFrom(req);
  const denied = { entityType: opts.entityType ?? "secure_field", entityId };
  const deniedAction = opts.deniedAction ?? "secret.reveal_denied";
  const state = await authState(req.cookies);
  if (!state.session) throw new ApiError(401, "UNAUTHENTICATED", "Sign in required");
  if (opts.passkey) {
    if (await verifyPasskey(req, state.session.sid, opts.passkey as AuthenticationResponseJSON, "confirm")) return null;
    await audit(deniedAction, ctx, { ...denied, detail: "face id" });
    return jsonError(400, "BAD_REQUEST", "Face ID didn't work. Enter your PIN.");
  }
  if (!pin) throw new ApiError(403, "PIN_REQUIRED", opts.missingPinMessage ?? "Enter your PIN to see this value");
  const result = await attemptPin(pin, state.session.epoch);
  if (result.ok) return null;
  if (result.reason === "wrong") await audit(deniedAction, ctx, denied);
  return pinFailureResponse(result, ctx, opts.wrongPinMessage);
}

/** The response for a PIN that wasn't accepted (shared by the lock screen and pinGate). */
export async function pinFailureResponse(result: Exclude<UnlockResult, { ok: true }>, ctx: AuditContext, wrongPinMessage = "Wrong PIN") {
  if (result.reason === "retry") {
    return jsonError(409, "CONFLICT", "Another PIN try was being checked at the same moment. Try again.");
  }
  if (result.reason === "revoked") {
    const res = jsonError(401, "SIGNED_OUT", "You were signed out. Sign in again.");
    clearAll(res);
    return res;
  }
  if (result.lockedOut) {
    await audit("pin.lockout", ctx);
    const res = jsonError(401, "SIGNED_OUT", "Too many wrong PINs. Sign in again.");
    clearAll(res);
    return res;
  }
  return jsonError(400, "WRONG_PIN", wrongPinMessage, { attemptsLeft: result.attemptsLeft });
}

export async function parseReveal(req: NextRequest) {
  return revealBody.parse(await readJson(req));
}

export function secretResponse(value: string) {
  return NextResponse.json({ value }, { headers: { "Cache-Control": "no-store, private" } });
}
