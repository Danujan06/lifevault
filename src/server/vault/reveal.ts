import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { attemptPin } from "@/server/auth/pin";
import { clearAll } from "@/server/auth/session";
import { ApiError, jsonError, readJson } from "@/server/http";

export const revealBody = z.object({
  pin: z.string().max(12).optional(),
  purpose: z.enum(["reveal", "copy"]).default("reveal"),
});

/**
 * Shared PIN gate for revealing secrets. Wrong PINs count towards the same 5-try lockout as
 * the lock screen, so this endpoint can't be used to brute-force the PIN.
 * Returns a Response to send instead (wrong PIN / signed out), or null when allowed.
 */
export async function pinGate(
  req: NextRequest,
  requirePin: boolean,
  pin: string | undefined,
  entityId: string,
  missingPinMessage = "Enter your PIN to see this value",
) {
  if (!requirePin) return null;
  const ctx = auditContextFrom(req);
  if (!pin) throw new ApiError(403, "PIN_REQUIRED", missingPinMessage);
  const result = await attemptPin(pin);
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
