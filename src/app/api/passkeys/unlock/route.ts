import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { audit, auditContextFrom } from "@/server/audit";
import { isSecureUrl } from "@/server/auth/cookies";
import { clearChallenge, finishUnlock } from "@/server/auth/passkeys";
import { authState, setUnlocked } from "@/server/auth/session";
import { ApiError, readJson, route } from "@/server/http";

const body = z.object({ response: z.looseObject({ id: z.string(), type: z.string() }) });

export const POST = route(async (req: NextRequest) => {
  const state = await authState(req.cookies);
  if (!state.session) throw new ApiError(401, "UNAUTHENTICATED", "Sign in required");
  if (!state.pinSet) throw new ApiError(403, "PIN_NOT_SET", "Set a PIN first");
  const { response } = body.parse(await readJson(req));
  const ctx = auditContextFrom(req);
  if (!(await finishUnlock(req, state.session.sid, response as unknown as AuthenticationResponseJSON))) {
    await audit("passkey.failed", ctx);
    throw new ApiError(400, "BAD_REQUEST", "Face ID didn't work. Use your PIN.");
  }
  await audit("passkey.unlock", ctx);
  const res = NextResponse.json({ ok: true });
  await setUnlocked(res, state.session.sid, isSecureUrl(req.nextUrl), req.headers.get("user-agent"));
  clearChallenge(res);
  return res;
});
