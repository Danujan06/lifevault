import "server-only";
import { timingSafeEqual } from "node:crypto";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { env } from "@/server/env";
import { randomToken, type OAuthState } from "./tokens";

/**
 * "Sign in with Google" using the authorization-code flow with PKCE, state and nonce.
 * Scopes are identity-only (openid email profile); data access uses a separate refresh token.
 */

function client(redirectUri: string): OAuth2Client {
  const e = env();
  return new OAuth2Client({ clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET, redirectUri });
}

export function redirectUriFor(origin: string): string {
  return `${env().LV_APP_URL ?? origin}/api/auth/callback/google`;
}

export async function startGoogleSignIn(origin: string, next: string): Promise<{ url: string; state: OAuthState }> {
  const redirectUri = redirectUriFor(origin);
  const c = client(redirectUri);
  const { codeVerifier, codeChallenge } = await c.generateCodeVerifierAsync();
  const state: OAuthState = { state: randomToken(), verifier: codeVerifier, nonce: randomToken(), next };
  const url = new URL(
    c.generateAuthUrl({
      scope: ["openid", "email", "profile"],
      state: state.state,
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
      prompt: "select_account",
      access_type: "online",
      login_hint: env().LV_ALLOWED_EMAIL,
    }),
  );
  url.searchParams.set("nonce", state.nonce);
  return { url: url.toString(), state };
}

export type CallbackResult = { ok: true; email: string } | { ok: false; reason: "state" | "denied" | "failed"; email?: string };

export async function finishGoogleSignIn(
  origin: string,
  params: URLSearchParams,
  saved: OAuthState | null,
): Promise<CallbackResult> {
  const code = params.get("code");
  const state = params.get("state");
  if (!saved || !code || !state || !sameString(state, saved.state)) return { ok: false, reason: "state" };
  try {
    const c = client(redirectUriFor(origin));
    const { tokens } = await c.getToken({ code, codeVerifier: saved.verifier });
    if (!tokens.id_token) return { ok: false, reason: "failed" };
    const ticket = await c.verifyIdToken({ idToken: tokens.id_token, audience: env().GOOGLE_CLIENT_ID! });
    const p = ticket.getPayload();
    if (!p || p.nonce !== saved.nonce) return { ok: false, reason: "state" };
    const email = (p.email ?? "").toLowerCase();
    const allowed = (env().LV_ALLOWED_EMAIL ?? "").toLowerCase();
    if (!p.email_verified || !allowed || email !== allowed) return { ok: false, reason: "denied", email };
    return { ok: true, email };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
