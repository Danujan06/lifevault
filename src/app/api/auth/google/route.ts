import { NextResponse, type NextRequest } from "next/server";
import { cookieName, cookieOptions, isSecureUrl } from "@/server/auth/cookies";
import { startGoogleSignIn } from "@/server/auth/google-oidc";
import { safeNext, sealOAuthState } from "@/server/auth/tokens";
import { env, googleSignInConfigured } from "@/server/env";

export async function GET(req: NextRequest) {
  if (!googleSignInConfigured()) {
    return NextResponse.redirect(new URL("/login?error=not_configured", req.url), 303);
  }
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const { url, state } = await startGoogleSignIn(req.nextUrl.origin, next);
  const secure = isSecureUrl(req.nextUrl);
  const res = NextResponse.redirect(url, 303);
  res.cookies.set(cookieName("oauth", secure), await sealOAuthState(env().LV_SESSION_SECRET, state), cookieOptions("oauth", secure));
  return res;
}
