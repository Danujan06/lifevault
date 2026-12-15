import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { isSecureUrl } from "@/server/auth/cookies";
import { attemptPin } from "@/server/auth/pin";
import { authState, clearAll, setUnlocked } from "@/server/auth/session";
import { ApiError, jsonError, readJson, route } from "@/server/http";

const body = z.object({ pin: z.string().max(12) });

export const POST = route(async (req: NextRequest) => {
  const state = await authState(req.cookies);
  if (!state.session) throw new ApiError(401, "UNAUTHENTICATED", "Sign in required");
  if (!state.pinSet) throw new ApiError(403, "PIN_NOT_SET", "Set a PIN first");
  const { pin } = body.parse(await readJson(req));
  const ctx = auditContextFrom(req);

  const result = await attemptPin(pin, state.session.epoch);
  if (result.ok) {
    await audit("pin.unlock", ctx);
    const res = NextResponse.json({ ok: true });
    await setUnlocked(res, state.session.sid, isSecureUrl(req.nextUrl), req.headers.get("user-agent"));
    return res;
  }
  if (result.lockedOut) {
    await audit("pin.lockout", ctx);
    const res = jsonError(401, "SIGNED_OUT", "Too many wrong PINs. Sign in again.");
    clearAll(res);
    return res;
  }
  await audit("pin.failed", ctx);
  return jsonError(400, "WRONG_PIN", "Wrong PIN", { attemptsLeft: result.attemptsLeft });
});
