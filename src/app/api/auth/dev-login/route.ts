import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { isSecureUrl } from "@/server/auth/cookies";
import { issueSession } from "@/server/auth/session";
import { devLoginAllowed, env } from "@/server/env";

/** Local development and e2e tests only. Disabled on Vercel whatever the env vars say. */
export async function POST(req: NextRequest) {
  if (!devLoginAllowed()) return new NextResponse("Not found", { status: 404 });
  const email = env().LV_ALLOWED_EMAIL ?? "dev@lifevault.local";
  const res = NextResponse.redirect(new URL("/", req.url), 303);
  await issueSession(res, email, isSecureUrl(req.nextUrl), req.headers.get("user-agent"));
  await audit("login.dev", auditContextFrom(req));
  return res;
}
