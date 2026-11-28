import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextResponse } from "next/server";
import { env } from "@/server/env";
import { ApiError } from "@/server/http";
import { lockProfileFor } from "@/server/lock-settings";
import { getSetting } from "@/server/settings";
import { cookieName, cookieOptions, readCookie, allCookieNames } from "./cookies";
import { randomToken, signSession, signUnlock, verifySession, verifyUnlock, type SessionClaims } from "./tokens";

export interface AuthState {
  session: SessionClaims | null;
  unlocked: boolean;
  pinSet: boolean;
}

type CookieReader = { get(name: string): { value: string } | undefined };

/**
 * Full check (signature, expiry, session epoch, unlock cookie, PIN existence).
 * The proxy only does the cheap signature check; this one also consults the store,
 * so "sign out everywhere" and PIN lockouts take effect immediately.
 */
export async function authState(jar: CookieReader): Promise<AuthState> {
  const e = env();
  const session = await verifySession(e.LV_SESSION_SECRET, readCookie(jar, "session"));
  if (!session) return { session: null, unlocked: false, pinSet: false };
  const epoch = (await getSetting("session_epoch")) ?? "0";
  if (session.epoch !== epoch) return { session: null, unlocked: false, pinSet: false };
  const pinSet = Boolean(await getSetting("pin_hash"));
  const unlock = await verifyUnlock(e.LV_SESSION_SECRET, readCookie(jar, "unlock"), session.sid);
  return { session, unlocked: Boolean(unlock), pinSet };
}

/** For route handlers. `unlocked` (default true) also requires a PIN-unlocked session. */
export async function requireApi(req: { cookies: CookieReader }, opts: { unlocked?: boolean } = {}) {
  const state = await authState(req.cookies);
  if (!state.session) throw new ApiError(401, "UNAUTHENTICATED", "Sign in required");
  if (opts.unlocked !== false) {
    if (!state.pinSet) throw new ApiError(403, "PIN_NOT_SET", "Set a PIN first");
    if (!state.unlocked) throw new ApiError(423, "LOCKED", "App is locked");
  }
  return state as AuthState & { session: SessionClaims };
}

/** For server components/layouts. Redirects instead of throwing. */
export async function requirePage(opts: { unlocked?: boolean; next?: string } = {}) {
  const state = await authState(await cookies());
  if (!state.session) redirect(`/login${opts.next ? `?next=${encodeURIComponent(opts.next)}` : ""}`);
  if (opts.unlocked !== false) {
    if (!state.pinSet) redirect("/setup-pin");
    if (!state.unlocked) redirect("/lock");
  }
  return state as AuthState & { session: SessionClaims };
}

export async function issueSession(res: NextResponse, email: string, secure: boolean, userAgent: string | null): Promise<string> {
  const e = env();
  const sid = randomToken(16);
  const epoch = (await getSetting("session_epoch")) ?? "0";
  res.cookies.set(cookieName("session", secure), await signSession(e.LV_SESSION_SECRET, { email, sid, epoch }), cookieOptions("session", secure));
  await setUnlocked(res, sid, secure, userAgent);
  return sid;
}

/** The unlock cookie lives as long as this device's auto-lock time (Settings → Auto-lock). */
export async function setUnlocked(res: NextResponse, sid: string, secure: boolean, userAgent: string | null): Promise<void> {
  const e = env();
  const { idleMinutes } = await lockProfileFor(userAgent);
  res.cookies.set(cookieName("unlock", secure), await signUnlock(e.LV_SESSION_SECRET, sid, idleMinutes), cookieOptions("unlock", secure, idleMinutes));
}

export function clearUnlock(res: NextResponse): void {
  for (const name of allCookieNames("unlock")) res.cookies.set(name, "", { path: "/", maxAge: 0, secure: name.startsWith("__Host-") });
}

export function clearAll(res: NextResponse): void {
  for (const kind of ["session", "unlock", "oauth", "webauthn"] as const) {
    for (const name of allCookieNames(kind)) res.cookies.set(name, "", { path: "/", maxAge: 0, secure: name.startsWith("__Host-") });
  }
}
