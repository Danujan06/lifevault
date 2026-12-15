import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { verifyPasskey } from "@/server/auth/passkeys";
import { attemptPin } from "@/server/auth/pin";
import { authState, clearAll } from "@/server/auth/session";
import { ApiError, jsonError, readJson } from "@/server/http";

export const revealBody = z.object({
  pin: z.string().max(12).optional(),
  /** A Face ID answer to a "confirm" challenge, instead of the PIN. */
  passkey: z.looseObject({ id: z.string(), type: z.string() }).optional(),
  purpose: z.enum(["reveal", "copy"]).default("reveal"),
});

/**
 * Shared PIN gate for revealing secrets, and for anything else that asks for the PIN again
 * (changing the PIN, adding Face ID): every PIN typed by a person must go through here or
 * through the lock screen, so no endpoint can be used to guess it without hitting the lockout. Wrong PINs count towards the same 5-try lockout as
 * the lock screen, so this endpoint can't be used to brute-force the PIN. A Face ID answer to a
 * fresh "confirm" challenge (bound to this session) is accepted instead of the PIN; a failed one
 * is refused but doesn't count towards the lockout (it can't be guessed).
 * Returns a Response to send instead (wrong PIN / signed out), or null when allowed.
 */
export async function pinGate(
  req: NextRequest,
  requirePin: boolean,
  pin: string | undefined,
  entityId: string,
  missingPinMessage = "Enter your PIN to see this value",
  passkey?: unknown,
) {
  if (!requirePin) return null;
  const ctx = auditContextFrom(req);
  const state = await authState(req.cookies);
  if (!state.session) throw new ApiError(401, "UNAUTHENTICATED", "Sign in required");
  if (passkey) {
    if (await verifyPasskey(req, state.session.sid, passkey as AuthenticationResponseJSON, "confirm")) return null;
    await audit("secret.reveal_denied", ctx, { entityType: "secure_field", entityId, detail: "face id" });
    return jsonError(400, "BAD_REQUEST", "Face ID didn't work. Enter your PIN.");
  }
  if (!pin) throw new ApiError(403, "PIN_REQUIRED", missingPinMessage);
  const result = await attemptPin(pin, state.session.epoch);
  if (result.ok) return null;
  await audit("secret.reveal_denied", ctx, { entityType: "secure_field", entityId });
  if (result.lockedOut) {
    await audit("pin.lockout", ctx);
    const res = jsonError(401, "SIGNED_OUT", "Too many wrong PINs. Sign in again.");
    clearAll(res);
    return res;
  }
  return jsonError(400, "WRONG_PIN", "Wrong PIN", { attemptsLeft: result.attemptsLeft });
}

export async function parseReveal(req: NextRequest) {
  return revealBody.parse(await readJson(req));
}

export function secretResponse(value: string) {
  return NextResponse.json({ value }, { headers: { "Cache-Control": "no-store, private" } });
}
