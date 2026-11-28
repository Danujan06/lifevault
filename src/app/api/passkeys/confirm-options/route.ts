import { NextResponse, type NextRequest } from "next/server";
import { authOptions } from "@/server/auth/passkeys";
import { requireApi } from "@/server/auth/session";
import { ApiError, route } from "@/server/http";

/** A Face ID challenge to confirm it's you instead of typing the PIN (unlocked session required). */
export const POST = route(async (req: NextRequest) => {
  const { session } = await requireApi(req);
  const res = NextResponse.json({});
  const options = await authOptions(req, res, session.sid, "confirm");
  if (!options) throw new ApiError(404, "NOT_FOUND", "Face ID isn't set up");
  return NextResponse.json({ options }, { headers: res.headers });
});
