import { NextResponse, type NextRequest } from "next/server";
import { unlockOptions } from "@/server/auth/passkeys";
import { authState } from "@/server/auth/session";
import { ApiError, route } from "@/server/http";

/** Challenge for unlocking with Face ID. Signed in (Google) but locked is enough. */
export const POST = route(async (req: NextRequest) => {
  const state = await authState(req.cookies);
  if (!state.session) throw new ApiError(401, "UNAUTHENTICATED", "Sign in required");
  if (!state.pinSet) throw new ApiError(403, "PIN_NOT_SET", "Set a PIN first");
  const res = NextResponse.json({});
  const options = await unlockOptions(req, res, state.session.sid);
  if (!options) throw new ApiError(404, "NOT_FOUND", "Face ID isn't set up");
  return NextResponse.json({ options }, { headers: res.headers });
});
