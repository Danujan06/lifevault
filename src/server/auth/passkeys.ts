import "server-only";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { NextRequest, NextResponse } from "next/server";
import { env } from "@/server/env";
import { getSetting, setSetting } from "@/server/settings";
import { cookieName, cookieOptions, isSecureUrl, readCookie, allCookieNames } from "./cookies";
import { signWebAuthnChallenge, verifyWebAuthnChallenge, type ChallengePurpose } from "./tokens";

/**
 * Face ID / Touch ID unlock with passkeys (WebAuthn, platform authenticator, user verification
 * required). A passkey only replaces typing the PIN: the Google session is still required, and
 * the PIN stays as the fallback. Public keys (no secrets) are kept in the `passkeys` setting.
 */

export interface StoredPasskey {
  id: string; // credential id, base64url
  publicKey: string; // COSE public key, base64url
  counter: number;
  transports: string[];
  name: string;
  createdAt: string;
  lastUsedAt: string;
}

export interface PasskeyDTO {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string;
}

const MAX_PASSKEYS = 10;

export async function listPasskeys(): Promise<StoredPasskey[]> {
  const raw = await getSetting("passkeys");
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? (v as StoredPasskey[]).filter((p) => p && typeof p.id === "string" && typeof p.publicKey === "string") : [];
  } catch {
    return [];
  }
}

async function savePasskeys(list: StoredPasskey[]) {
  await setSetting("passkeys", JSON.stringify(list));
}

export const toDTO = (p: StoredPasskey): PasskeyDTO => ({ id: p.id, name: p.name, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt });

/** Origins a ceremony may come from: this request's origin and the configured app URL. */
function origins(req: NextRequest): string[] {
  const out = new Set([req.nextUrl.origin]);
  const app = env().LV_APP_URL;
  if (app) out.add(new URL(app).origin);
  return [...out];
}

const rpId = (req: NextRequest) => req.nextUrl.hostname;

async function setChallenge(res: NextResponse, req: NextRequest, sid: string, challenge: string, purpose: ChallengePurpose) {
  const secure = isSecureUrl(req.nextUrl);
  res.cookies.set(cookieName("webauthn", secure), await signWebAuthnChallenge(env().LV_SESSION_SECRET, { sid, challenge, purpose }), cookieOptions("webauthn", secure));
}

async function takeChallenge(req: NextRequest, sid: string, purpose: ChallengePurpose) {
  return verifyWebAuthnChallenge(env().LV_SESSION_SECRET, readCookie(req.cookies, "webauthn"), sid, purpose);
}

export function clearChallenge(res: NextResponse) {
  for (const name of allCookieNames("webauthn")) res.cookies.set(name, "", { path: "/", maxAge: 0, secure: name.startsWith("__Host-") });
}

export async function registrationOptions(req: NextRequest, res: NextResponse, s: { sid: string; email: string }) {
  const existing = await listPasskeys();
  const options = await generateRegistrationOptions({
    rpName: "LifeVault",
    rpID: rpId(req),
    userName: s.email,
    userDisplayName: s.email,
    attestationType: "none",
    excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports })),
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
    preferredAuthenticatorType: "localDevice",
  });
  await setChallenge(res, req, s.sid, options.challenge, "register");
  return options;
}

export async function finishRegistration(req: NextRequest, sid: string, response: RegistrationResponseJSON, name: string): Promise<PasskeyDTO | null> {
  const challenge = await takeChallenge(req, sid, "register");
  if (!challenge) return null;
  const v = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origins(req),
    expectedRPID: rpId(req),
    requireUserVerification: true,
  }).catch(() => null);
  if (!v?.verified) return null;
  const c = v.registrationInfo.credential;
  const now = new Date().toISOString();
  const entry: StoredPasskey = {
    id: c.id,
    publicKey: Buffer.from(c.publicKey).toString("base64url"),
    counter: c.counter,
    transports: c.transports ?? [],
    name: name.trim().slice(0, 60) || "This device",
    createdAt: now,
    lastUsedAt: "",
  };
  const list = (await listPasskeys()).filter((p) => p.id !== entry.id);
  await savePasskeys([...list, entry].slice(-MAX_PASSKEYS));
  return toDTO(entry);
}

/** A Face ID challenge for unlocking, or for confirming it's you instead of typing the PIN. */
export async function authOptions(req: NextRequest, res: NextResponse, sid: string, purpose: "unlock" | "confirm" = "unlock") {
  const list = await listPasskeys();
  if (!list.length) return null;
  const options = await generateAuthenticationOptions({
    rpID: rpId(req),
    allowCredentials: list.map((p) => ({ id: p.id, transports: p.transports })),
    userVerification: "required",
  });
  await setChallenge(res, req, sid, options.challenge, purpose);
  return options;
}

export const unlockOptions = (req: NextRequest, res: NextResponse, sid: string) => authOptions(req, res, sid, "unlock");

export const finishUnlock = (req: NextRequest, sid: string, response: AuthenticationResponseJSON) => verifyPasskey(req, sid, response, "unlock");

/** Checks a Face ID answer against the challenge issued for `purpose` (each challenge works once per cookie). */
export async function verifyPasskey(req: NextRequest, sid: string, response: AuthenticationResponseJSON, purpose: "unlock" | "confirm"): Promise<boolean> {
  const challenge = await takeChallenge(req, sid, purpose);
  if (!challenge) return false;
  const list = await listPasskeys();
  const p = list.find((x) => x.id === response.id);
  if (!p) return false;
  const v = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origins(req),
    expectedRPID: rpId(req),
    requireUserVerification: true,
    credential: { id: p.id, publicKey: new Uint8Array(Buffer.from(p.publicKey, "base64url")), counter: p.counter, transports: p.transports as never },
  }).catch(() => null);
  if (!v?.verified) return false;
  p.counter = v.authenticationInfo.newCounter;
  p.lastUsedAt = new Date().toISOString();
  await savePasskeys(list);
  return true;
}

export async function removePasskey(id: string): Promise<boolean> {
  const list = await listPasskeys();
  const next = list.filter((p) => p.id !== id);
  if (next.length === list.length) return false;
  await savePasskeys(next);
  return true;
}
