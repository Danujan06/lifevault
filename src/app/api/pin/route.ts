import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { isSecureUrl } from "@/server/auth/cookies";
import { PIN_RE, setPin } from "@/server/auth/pin";
import { authState, setUnlocked } from "@/server/auth/session";
import { ApiError, readJson, route } from "@/server/http";
import { pinGate } from "@/server/vault/reveal";

const body = z.object({
  pin: z.string().regex(PIN_RE),
  currentPin: z.string().optional(),
});

/** Sets the PIN the first time (signed in), or changes it (unlocked + current PIN). */
export const PUT = route(async (req: NextRequest) => {
  const state = await authState(req.cookies);
  if (!state.session) throw new ApiError(401, "UNAUTHENTICATED", "Sign in required");
  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) throw new ApiError(400, "BAD_REQUEST", "PIN must be 4 to 6 digits");
  const { pin, currentPin } = parsed.data;

  if (state.pinSet) {
    if (!state.unlocked) throw new ApiError(423, "LOCKED", "App is locked");
    if (!currentPin) throw new ApiError(400, "WRONG_PIN", "Current PIN is wrong");
    // Counts towards the same lockout as the lock screen.
    const denied = await pinGate(req, true, currentPin, "pin", {
      wrongPinMessage: "Current PIN is wrong",
      deniedAction: "pin.failed",
      entityType: "pin",
    });
    if (denied) return denied;
  }
  await setPin(pin);
  await audit(state.pinSet ? "pin.changed" : "pin.set", auditContextFrom(req));
  const res = NextResponse.json({ ok: true });
  await setUnlocked(res, state.session.sid, isSecureUrl(req.nextUrl), req.headers.get("user-agent"));
  return res;
});
