import { NextResponse, type NextRequest } from "next/server";
import { cookieName, cookieOptions, isSecureUrl, readCookie } from "@/server/auth/cookies";
import { signUnlock, verifySession, verifyUnlock } from "@/server/auth/tokens";

/**
 * Request gate that runs before every page and API route:
 *  1. security headers + per-request CSP nonce
 *  2. Origin check on state-changing API calls (CSRF defence on top of SameSite cookies)
 *  3. cheap session + PIN-unlock checks (signature only; route handlers re-check fully)
 *  4. slides the PIN-unlock cookie forward while the user is active
 */

const PUBLIC_PAGES = new Set(["/login", "/offline", "/privacy"]);
// /api/cron/* checks CRON_SECRET itself; /api/ics/<token> is authorised by its secret token;
const PUBLIC_API = ["/api/auth/", "/api/health", "/api/lock", "/api/dev/", "/api/cron/", "/api/ics/"];
// /api/mcp (Claude connector) checks its bearer key itself. Exact path only, so nothing added
// under it later becomes public by accident.
const PUBLIC_API_EXACT = new Set(["/api/mcp"]);
const SESSION_ONLY_PAGES = new Set(["/lock", "/setup-pin"]);
const SESSION_ONLY_API = new Set(["/api/unlock", "/api/pin", "/api/passkeys/unlock-options", "/api/passkeys/unlock"]);
/**
 * Slide the unlock cookie once it is this old: a minute, or a third of the idle time if that is
 * shorter. With a 1-minute auto-lock the cookie lasts 60 s, so waiting 60 s to refresh it meant
 * it had always expired first and the app locked while in use.
 */
const unlockRefreshAfterSeconds = (idleMinutes: number) => Math.min(60, (idleMinutes * 60) / 3);

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const secureReq = isSecureUrl(req.nextUrl);

  const deny = (status: number, code: string, message: string) =>
    withSecurityHeaders(NextResponse.json({ error: { code, message } }, { status }), nonce, secureReq);

  // /api/lock is exempt: locking is always harmless and must work from keepalive/beacon calls.
  // /api/mcp is exempt: Claude calls it server-to-server with a bearer key and no cookies.
  if (isApi && pathname !== "/api/lock" && pathname !== "/api/mcp" && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !originAllowed(req)) {
    return deny(403, "FORBIDDEN", "Cross-origin request blocked");
  }

  const isPublic = isApi ? PUBLIC_API_EXACT.has(pathname) || PUBLIC_API.some((p) => pathname.startsWith(p)) : PUBLIC_PAGES.has(pathname);
  const secret = process.env.LV_SESSION_SECRET;

  let unlockRefresh: { sid: string; idle: number | null } | null = null;
  if (!isPublic) {
    if (!secret) return deny(500, "INTERNAL", "Server is not configured");
    const session = await verifySession(secret, readCookie(req.cookies, "session"));
    if (!session) {
      if (isApi) return deny(401, "UNAUTHENTICATED", "Sign in required");
      const url = new URL("/login", req.url);
      if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
      return withSecurityHeaders(NextResponse.redirect(url, 303), nonce, secureReq);
    }
    const sessionOnly = isApi ? SESSION_ONLY_API.has(pathname) : SESSION_ONLY_PAGES.has(pathname);
    const unlock = await verifyUnlock(secret, readCookie(req.cookies, "unlock"), session.sid);
    if (!unlock && !sessionOnly) {
      if (isApi) return deny(423, "LOCKED", "App is locked");
      const url = new URL("/lock", req.url);
      if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
      return withSecurityHeaders(NextResponse.redirect(url, 303), nonce, secureReq);
    }
    const idleMinutes = unlock?.idle ?? (Number(process.env.LV_PIN_IDLE_MINUTES ?? "5") || 5);
    if (unlock && Date.now() / 1000 - unlock.iat > unlockRefreshAfterSeconds(idleMinutes)) {
      unlockRefresh = { sid: session.sid, idle: unlock.idle };
    }
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  const res = NextResponse.next({ request: { headers: requestHeaders } });

  // Only slide the unlock window on real activity, not on the lock call itself.
  if (unlockRefresh && secret && pathname !== "/api/lock") {
    const idle = unlockRefresh.idle ?? (Number(process.env.LV_PIN_IDLE_MINUTES ?? "5") || 5);
    res.cookies.set(cookieName("unlock", secureReq), await signUnlock(secret, unlockRefresh.sid, idle), cookieOptions("unlock", secureReq, idle));
  }
  withSecurityHeaders(res, nonce, secureReq);
  // A saved PDF is shown inside the app's own viewer (an iframe on our origin). The file route
  // sets its own locked-down CSP; here only same-origin framing is allowed instead of none.
  if (ATTACHMENT_FILE.test(pathname) && req.method === "GET") {
    res.headers.delete("Content-Security-Policy");
    res.headers.set("X-Frame-Options", "SAMEORIGIN");
  }
  return res;
}

const ATTACHMENT_FILE = /^\/api\/attachments\/[^/]+$/;

function originAllowed(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const allowed = new Set([req.nextUrl.origin]);
  if (process.env.LV_APP_URL) allowed.add(new URL(process.env.LV_APP_URL).origin);
  return allowed.has(origin);
}

function withSecurityHeaders(res: NextResponse, nonce: string, secure: boolean): NextResponse {
  const isDev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (used by Radix/Sonner positioning) can't carry nonces.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
    ...(secure ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  // "same-origin" rather than "no-referrer": the latter makes browsers send `Origin: null` on form posts.
  res.headers.set("Referrer-Policy", "same-origin");
  res.headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(), payment=(), usb=()");
  res.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  if (secure) res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  return res;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|icon.png|icons/|sw.js|manifest.webmanifest|robots.txt).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
