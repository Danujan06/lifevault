import { hkdfSync, randomBytes } from "node:crypto";
import { EncryptJWT, SignJWT, jwtDecrypt, jwtVerify } from "jose";

/**
 * Signed/encrypted cookie tokens. Pure functions of a secret so they work in the proxy,
 * route handlers and unit tests alike. Separate keys per purpose are derived with HKDF.
 */

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const OAUTH_TTL_SECONDS = 10 * 60;
export const WEBAUTHN_TTL_SECONDS = 5 * 60;
const ISSUER = "lifevault";

function deriveKey(secret: string, purpose: string): Uint8Array {
  return new Uint8Array(hkdfSync("sha256", Buffer.from(secret, "utf8"), Buffer.alloc(0), `lifevault:${purpose}`, 32));
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export interface SessionClaims {
  email: string;
  sid: string;
  epoch: string;
  iat: number;
}

export async function signSession(secret: string, c: { email: string; sid: string; epoch: string }): Promise<string> {
  return new SignJWT({ typ: "session", sid: c.sid, epoch: c.epoch })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(c.email)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(deriveKey(secret, "session"));
}

export async function verifySession(secret: string, token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, deriveKey(secret, "session"), { issuer: ISSUER, algorithms: ["HS256"] });
    if (payload.typ !== "session" || typeof payload.sub !== "string" || typeof payload.sid !== "string") return null;
    return { email: payload.sub, sid: payload.sid, epoch: String(payload.epoch ?? "0"), iat: payload.iat ?? 0 };
  } catch {
    return null;
  }
}

export interface UnlockClaims {
  sid: string;
  iat: number;
  /** The auto-lock time it was issued with, so sliding it forward keeps the device's setting. */
  idle: number | null;
}

export async function signUnlock(secret: string, sid: string, idleMinutes: number): Promise<string> {
  return new SignJWT({ typ: "unlock", sid, idle: idleMinutes })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${idleMinutes * 60}s`)
    .sign(deriveKey(secret, "unlock"));
}

/** Valid only for the same session id, so an unlock cookie can't be reused with another session. */
export async function verifyUnlock(secret: string, token: string | undefined, sid: string): Promise<UnlockClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, deriveKey(secret, "unlock"), { issuer: ISSUER, algorithms: ["HS256"] });
    if (payload.typ !== "unlock" || payload.sid !== sid) return null;
    const idle = typeof payload.idle === "number" && payload.idle >= 1 && payload.idle <= 120 ? payload.idle : null;
    return { sid, iat: payload.iat ?? 0, idle };
  } catch {
    return null;
  }
}

export interface OAuthState {
  state: string;
  verifier: string;
  nonce: string;
  next: string;
}

/** Encrypted (not just signed) because it carries the PKCE verifier. */
export async function sealOAuthState(secret: string, s: OAuthState): Promise<string> {
  return new EncryptJWT({ typ: "oauth", ...s })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${OAUTH_TTL_SECONDS}s`)
    .encrypt(deriveKey(secret, "oauth"));
}

export async function openOAuthState(secret: string, token: string | undefined): Promise<OAuthState | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtDecrypt(token, deriveKey(secret, "oauth"), { issuer: ISSUER });
    if (payload.typ !== "oauth") return null;
    const { state, verifier, nonce, next } = payload as Record<string, unknown>;
    if ([state, verifier, nonce, next].some((v) => typeof v !== "string")) return null;
    return { state, verifier, nonce, next } as OAuthState;
  } catch {
    return null;
  }
}

/** What a Face ID challenge is for: adding a device, unlocking, or confirming instead of the PIN. */
export type ChallengePurpose = "register" | "unlock" | "confirm";

/** A Face ID / passkey challenge, bound to the session and to what it's for. */
export async function signWebAuthnChallenge(secret: string, c: { sid: string; challenge: string; purpose: ChallengePurpose }): Promise<string> {
  return new SignJWT({ typ: "webauthn", ...c })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${WEBAUTHN_TTL_SECONDS}s`)
    .sign(deriveKey(secret, "webauthn"));
}

export async function verifyWebAuthnChallenge(secret: string, token: string | undefined, sid: string, purpose: ChallengePurpose): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, deriveKey(secret, "webauthn"), { issuer: ISSUER, algorithms: ["HS256"] });
    if (payload.typ !== "webauthn" || payload.sid !== sid || payload.purpose !== purpose || typeof payload.challenge !== "string") return null;
    return payload.challenge;
  } catch {
    return null;
  }
}

/** Only same-site relative paths are allowed as post-login redirects. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.startsWith("/api/") || next === "/login" || next === "/lock") return "/";
  return next;
}
