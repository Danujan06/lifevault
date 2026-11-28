"use client";

import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { api } from "@/lib/api";

/** Set once Face ID is added on this device, so the lock screen knows to offer it here (and only here). */
const DEVICE_KEY = "lv.passkey";

export function hasDevicePasskey(): boolean {
  try {
    return Boolean(localStorage.getItem(DEVICE_KEY));
  } catch {
    return false;
  }
}

export function devicePasskeyId(): string | null {
  try {
    return localStorage.getItem(DEVICE_KEY);
  } catch {
    return null;
  }
}

export function forgetDevicePasskey() {
  try {
    localStorage.removeItem(DEVICE_KEY);
  } catch {}
}

/** Phones and tablets with Face ID / Touch ID / fingerprint. Desktops keep the PIN only. */
export async function canUseFaceId(): Promise<boolean> {
  if (typeof window === "undefined" || !browserSupportsWebAuthn()) return false;
  if (!window.matchMedia("(pointer: coarse)").matches) return false;
  return platformAuthenticatorIsAvailable().catch(() => false);
}

/** The name iPhones call it; Android calls it fingerprint / face unlock. */
export function biometricName(): string {
  if (typeof navigator === "undefined") return "Face ID";
  return /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? "Face ID" : "fingerprint";
}

type RegOptions = Parameters<typeof startRegistration>[0]["optionsJSON"];
type AuthOptions = Parameters<typeof startAuthentication>[0]["optionsJSON"];

/**
 * Two steps on purpose: Safari only shows Face ID straight from a tap, so the server round trip
 * (checking the PIN, getting the challenge) happens first and the tap that follows calls the prompt.
 */
export async function prepareFaceId(pin: string): Promise<RegOptions> {
  const { options } = await api<{ options: RegOptions }>("/api/passkeys/register-options", { method: "POST", body: { pin } });
  return options;
}

export async function addFaceId(options: RegOptions, name: string) {
  const response = await startRegistration({ optionsJSON: options });
  const { passkey } = await api<{ passkey: { id: string } }>("/api/passkeys/register", { method: "POST", body: { response, name } });
  localStorage.setItem(DEVICE_KEY, passkey.id);
  return passkey;
}

export async function prepareUnlock(): Promise<AuthOptions> {
  const { options } = await api<{ options: AuthOptions }>("/api/passkeys/unlock-options", { method: "POST", redirectOnAuth: false });
  return options;
}

export async function unlockWithFaceId(options: AuthOptions) {
  const response = await startAuthentication({ optionsJSON: options });
  await api("/api/passkeys/unlock", { method: "POST", body: { response }, redirectOnAuth: false });
  localStorage.setItem(DEVICE_KEY, response.id);
}

/** Face ID instead of the PIN for a protected value: returns the answer for the server to check. */
export async function confirmWithFaceId(): Promise<unknown> {
  const { options } = await api<{ options: AuthOptions }>("/api/passkeys/confirm-options", { method: "POST" });
  return startAuthentication({ optionsJSON: options });
}

/** Face ID dismissed or cancelled (as opposed to an error worth reporting). */
export function isCancelled(err: unknown): boolean {
  return err instanceof Error && (err.name === "NotAllowedError" || err.name === "AbortError");
}

export type { AuthOptions, RegOptions };
