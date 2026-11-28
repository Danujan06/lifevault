import { SESSION_TTL_SECONDS, OAUTH_TTL_SECONDS, WEBAUTHN_TTL_SECONDS } from "./tokens";

/**
 * Cookie names. On HTTPS we use the `__Host-` prefix (forces Secure, Path=/, no Domain).
 * On plain http://localhost the prefix can't be used (Safari rejects Secure cookies there),
 * so dev uses unprefixed names.
 */
export type CookieKind = "session" | "unlock" | "oauth" | "webauthn";

export function cookieName(kind: CookieKind, secure: boolean): string {
  return secure ? `__Host-lv_${kind}` : `lv_${kind}`;
}

export function allCookieNames(kind: CookieKind): string[] {
  return [cookieName(kind, true), cookieName(kind, false)];
}

export interface CookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax" | "strict";
  path: "/";
  maxAge: number;
}

export function cookieOptions(kind: CookieKind, secure: boolean, idleMinutes = 5): CookieOptions {
  const maxAge =
    kind === "session" ? SESSION_TTL_SECONDS : kind === "oauth" ? OAUTH_TTL_SECONDS : kind === "webauthn" ? WEBAUTHN_TTL_SECONDS : idleMinutes * 60;
  // Lax (not Strict) so the cookies are sent when returning from Google and when the iPhone
  // Home Screen app opens a deep link; state-changing API calls are additionally Origin-checked.
  return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge };
}

type CookieReader = { get(name: string): { value: string } | undefined };

export function readCookie(store: CookieReader, kind: CookieKind): string | undefined {
  for (const name of allCookieNames(kind)) {
    const v = store.get(name)?.value;
    if (v) return v;
  }
  return undefined;
}

export function isSecureUrl(url: URL): boolean {
  return url.protocol === "https:";
}
