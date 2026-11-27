import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { revokeAllSessions } from "@/server/auth/pin";
import { authState, clearAll } from "@/server/auth/session";
import { route } from "@/server/http";

/**
 * POST /api/auth/logout              -> sign out this device
 * POST /api/auth/logout?everywhere=1 -> sign out every device (bumps the session epoch)
 */
export const POST = route(async (req: NextRequest) => {
  const everywhere = req.nextUrl.searchParams.get("everywhere") === "1";
  const state = await authState(req.cookies);
  if (everywhere && state.session && state.unlocked) {
    await revokeAllSessions();
    await audit("logout.everywhere", auditContextFrom(req));
  } else if (state.session) {
    await audit("logout", auditContextFrom(req));
  }
  const res = NextResponse.json({ ok: true });
  clearAll(res);
  return res;
});
