import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { allCookieNames, isSecureUrl, readCookie } from "@/server/auth/cookies";
import { finishGoogleSignIn } from "@/server/auth/google-oidc";
import { issueSession } from "@/server/auth/session";
import { openOAuthState, safeNext } from "@/server/auth/tokens";
import { env } from "@/server/env";

export async function GET(req: NextRequest) {
  const saved = await openOAuthState(env().LV_SESSION_SECRET, readCookie(req.cookies, "oauth"));
  const result = await finishGoogleSignIn(req.nextUrl.origin, req.nextUrl.searchParams, saved);
  const ctx = auditContextFrom(req);
  const secure = isSecureUrl(req.nextUrl);

  let res: NextResponse;
  if (result.ok) {
    res = NextResponse.redirect(new URL(safeNext(saved?.next), req.url), 303);
    await issueSession(res, result.email, secure, req.headers.get("user-agent"));
    await audit("login.success", ctx);
  } else {
    if (result.reason === "denied") await audit("login.denied", ctx, { detail: "account not allowed" });
    res = NextResponse.redirect(new URL(`/login?error=${result.reason}`, req.url), 303);
  }
  for (const name of allCookieNames("oauth")) {
    res.cookies.set(name, "", { path: "/", maxAge: 0, secure: name.startsWith("__Host-") });
  }
  return res;
}
