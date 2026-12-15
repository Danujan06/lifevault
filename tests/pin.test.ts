import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

process.env.LV_STORE = "memory";
process.env.LV_SESSION_SECRET = "x".repeat(40);
process.env.LV_MASTER_KEYS = `k1:${randomBytes(32).toString("base64")}`;
process.env.LV_ACTIVE_KEY_ID = "k1";

const { attemptPin, MAX_PIN_ATTEMPTS, setPin } = await import("@/server/auth/pin");
const { getSetting, setSetting } = await import("@/server/settings");
const { getStore, resetMemoryStore } = await import("@/server/store");
const { ConflictError } = await import("@/server/store/types");

describe("PIN lockout", () => {
  beforeEach(async () => {
    resetMemoryStore();
    await setPin("2468");
    await setSetting("session_epoch", "0");
  });

  it("a right PIN unlocks and clears the count", async () => {
    expect(await attemptPin("1111", "0")).toEqual({ ok: false, lockedOut: false, attemptsLeft: MAX_PIN_ATTEMPTS - 1 });
    expect(await attemptPin("2468", "0")).toEqual({ ok: true });
    expect(await getSetting("pin_failed_count")).toBe("0");
  });

  it("parallel guesses each count: a burst can't get more than the allowed tries", async () => {
    const guesses = Array.from({ length: 50 }, (_, i) => String(1000 + i));
    const results = await Promise.all(guesses.map((g) => attemptPin(g, "0")));
    // The 5th wrong guess signs out everywhere; every guess after it is refused unchecked.
    expect(results.filter((r) => !r.ok && r.lockedOut)).toHaveLength(50 - (MAX_PIN_ATTEMPTS - 1));
    expect(await getSetting("session_epoch")).toBe("1");
    // Even the right PIN gets nothing with the revoked session.
    expect(await attemptPin("2468", "0")).toEqual({ ok: false, lockedOut: true, attemptsLeft: 0 });
  });

  it("a session revoked elsewhere gets no attempts", async () => {
    await setSetting("session_epoch", "3");
    expect(await attemptPin("2468", "0")).toEqual({ ok: false, lockedOut: true, attemptsLeft: 0 });
  });

  it("if another attempt changes the count first, the PIN is not checked", async () => {
    const store = await getStore();
    const realUpdate = store.update.bind(store);
    // Another server instance writes the count between this attempt's read and its write.
    store.update = async (table, id, patch, expected) => {
      store.update = realUpdate;
      await realUpdate(table, id, { value: "1" });
      return realUpdate(table, id, patch, expected);
    };
    await expect(attemptPin("2468", "0")).rejects.toBeInstanceOf(ConflictError);
    expect(await getSetting("pin_failed_count")).toBe("1");
  });
});
