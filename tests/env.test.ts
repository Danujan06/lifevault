import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { devLoginAllowed, env, resetEnvCache } from "@/server/env";

const BASE = {
  LV_SESSION_SECRET: "x".repeat(40),
  LV_MASTER_KEYS: `k1:${randomBytes(32).toString("base64")}`,
  LV_ACTIVE_KEY_ID: "k1",
};

describe("env guards", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    for (const k of Object.keys(process.env)) if (k.startsWith("LV_") || k.startsWith("GOOGLE_") || k === "VERCEL") delete process.env[k];
    Object.assign(process.env, BASE);
    resetEnvCache();
  });
  afterEach(() => {
    process.env = { ...saved };
    resetEnvCache();
  });

  it("defaults to the memory store, Asia/Colombo and LKR", () => {
    const e = env();
    expect(e.LV_STORE).toBe("memory");
    expect(e.LV_TIMEZONE).toBe("Asia/Colombo");
    expect(e.LV_CURRENCY).toBe("LKR");
    expect(e.LV_PIN_IDLE_MINUTES).toBe(5);
  });

  it("reports missing secrets by name without echoing values", () => {
    delete process.env.LV_SESSION_SECRET;
    expect(() => env()).toThrow(/LV_SESSION_SECRET/);
  });

  it("dev login only works off Vercel and only when enabled", () => {
    expect(devLoginAllowed()).toBe(false);
    process.env.LV_DEV_LOGIN = "true";
    expect(devLoginAllowed()).toBe(true);
    process.env.VERCEL = "1";
    expect(devLoginAllowed()).toBe(false);
  });

  it("refuses the memory store and a missing allowlist on Vercel", () => {
    process.env.VERCEL = "1";
    expect(() => env()).toThrow(/LV_STORE must be 'sheets'/);
    resetEnvCache();
    process.env.LV_STORE = "sheets";
    expect(() => env()).toThrow(/LV_ALLOWED_EMAIL/);
  });

  it("requires Google credentials for the sheets store", () => {
    process.env.LV_STORE = "sheets";
    expect(() => env()).toThrow(/GOOGLE_CLIENT_ID/);
  });
});
