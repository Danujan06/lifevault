import { describe, expect, it, vi } from "vitest";
import {
  openOAuthState,
  safeNext,
  sealOAuthState,
  signSession,
  signUnlock,
  verifySession,
  verifyUnlock,
} from "@/server/auth/tokens";
import { cookieName, cookieOptions, readCookie } from "@/server/auth/cookies";

const SECRET = "test-secret-that-is-long-enough-0123456789";
const OTHER = "another-secret-that-is-long-enough-987654321";

describe("session tokens", () => {
  it("verifies a signed session and exposes its claims", async () => {
    const t = await signSession(SECRET, { email: "me@example.com", sid: "s1", epoch: "3" });
    const c = await verifySession(SECRET, t);
    expect(c).toMatchObject({ email: "me@example.com", sid: "s1", epoch: "3" });
  });

  it("rejects tokens signed with another secret, garbage and missing tokens", async () => {
    const t = await signSession(OTHER, { email: "me@example.com", sid: "s1", epoch: "0" });
    expect(await verifySession(SECRET, t)).toBeNull();
    expect(await verifySession(SECRET, "not.a.jwt")).toBeNull();
    expect(await verifySession(SECRET, undefined)).toBeNull();
  });

  it("does not accept an unlock token as a session (separate derived keys)", async () => {
    const unlock = await signUnlock(SECRET, "s1", 5);
    expect(await verifySession(SECRET, unlock)).toBeNull();
  });
});

describe("unlock tokens", () => {
  it("is bound to the session id", async () => {
    const t = await signUnlock(SECRET, "s1", 5);
    expect(await verifyUnlock(SECRET, t, "s1")).not.toBeNull();
    expect(await verifyUnlock(SECRET, t, "s2")).toBeNull();
  });

  it("expires after the idle window", async () => {
    const t = await signUnlock(SECRET, "s1", 1);
    vi.useFakeTimers({ now: Date.now() + 61_000 });
    try {
      expect(await verifyUnlock(SECRET, t, "s1")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("oauth state", () => {
  it("round-trips encrypted state and hides the PKCE verifier", async () => {
    const s = { state: "st", verifier: "very-secret-verifier", nonce: "n", next: "/vault" };
    const sealed = await sealOAuthState(SECRET, s);
    expect(sealed).not.toContain("very-secret-verifier");
    expect(await openOAuthState(SECRET, sealed)).toEqual(s);
    expect(await openOAuthState(OTHER, sealed)).toBeNull();
  });
});

describe("safeNext", () => {
  it.each([
    ["/vault", "/vault"],
    ["/payments?x=1", "/payments?x=1"],
    [null, "/"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/api/me", "/"],
    ["/login", "/"],
  ])("%s -> %s", (input, out) => {
    expect(safeNext(input as string | null)).toBe(out);
  });
});

describe("cookies", () => {
  it("uses __Host- names on HTTPS and plain names on http://localhost", () => {
    expect(cookieName("session", true)).toBe("__Host-lv_session");
    expect(cookieName("session", false)).toBe("lv_session");
    expect(cookieOptions("unlock", true, 5)).toMatchObject({ httpOnly: true, secure: true, maxAge: 300, path: "/" });
  });

  it("reads either cookie name", () => {
    const jar = new Map([["__Host-lv_unlock", { value: "x" }]]);
    expect(readCookie({ get: (n) => jar.get(n) }, "unlock")).toBe("x");
    expect(readCookie({ get: () => undefined }, "unlock")).toBeUndefined();
  });
});

describe("unlock token carries the device's auto-lock time", () => {
  it("round-trips the idle minutes so the proxy can slide it forward unchanged", async () => {
    const t = await signUnlock(SECRET, "s1", 15);
    expect(await verifyUnlock(SECRET, t, "s1")).toMatchObject({ sid: "s1", idle: 15 });
    expect(await verifyUnlock(SECRET, t, "s2")).toBeNull();
  });
});
