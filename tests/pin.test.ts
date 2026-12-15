import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

process.env.LV_STORE = "memory";
process.env.LV_SESSION_SECRET = "x".repeat(40);
process.env.LV_MASTER_KEYS = `k1:${randomBytes(32).toString("base64")}`;
process.env.LV_ACTIVE_KEY_ID = "k1";

const { attemptPin, MAX_PIN_ATTEMPTS, setPin } = await import("@/server/auth/pin");
const { getSetting, setSetting } = await import("@/server/settings");
const { getStore, resetMemoryStore } = await import("@/server/store");

describe("PIN lockout", () => {
  beforeEach(async () => {
    resetMemoryStore();
    await setPin("2468");
    await setSetting("session_epoch", "0");
  });

  it("a right PIN unlocks and clears the count", async () => {
    expect(await attemptPin("1111", "0")).toEqual({ ok: false, reason: "wrong", lockedOut: false, attemptsLeft: MAX_PIN_ATTEMPTS - 1 });
    expect(await attemptPin("2468", "0")).toEqual({ ok: true });
    expect(await getSetting("pin_failed_count")).toBe("0");
  });

  it("parallel guesses each count: a burst can't get more than the allowed tries", async () => {
    const guesses = Array.from({ length: 50 }, (_, i) => String(1000 + i));
    const results = await Promise.all(guesses.map((g) => attemptPin(g, "0")));
    // The 5th wrong guess signs out everywhere; every guess after it is refused unchecked.
    const reasons = results.map((r) => (r.ok ? "ok" : r.reason === "wrong" && r.lockedOut ? "lockout" : r.reason));
    expect(reasons.filter((r) => r === "wrong")).toHaveLength(MAX_PIN_ATTEMPTS - 1);
    expect(reasons.filter((r) => r === "lockout")).toHaveLength(1);
    expect(reasons.filter((r) => r === "revoked")).toHaveLength(50 - MAX_PIN_ATTEMPTS);
    expect(await getSetting("session_epoch")).toBe("1");
    // Even the right PIN gets nothing with the revoked session.
    expect(await attemptPin("2468", "0")).toEqual({ ok: false, reason: "revoked" });
  });

  it("a session revoked elsewhere gets no attempts", async () => {
    await setSetting("session_epoch", "3");
    expect(await attemptPin("2468", "0")).toEqual({ ok: false, reason: "revoked" });
  });

  it("an attempt that loses the race to another one reads again and is counted after it", async () => {
    const store = await getStore();
    const realUpdate = store.update.bind(store);
    // Another server instance counts a try between this attempt's read and its write (once).
    store.update = async (table, id, patch, expected) => {
      store.update = realUpdate;
      await realUpdate(table, id, { value: "1" });
      return realUpdate(table, id, patch, expected);
    };
    expect(await attemptPin("1111", "0")).toEqual({ ok: false, reason: "wrong", lockedOut: false, attemptsLeft: MAX_PIN_ATTEMPTS - 2 });
  });

  it("an attempt that keeps losing the race gives up without checking the PIN", async () => {
    const store = await getStore();
    const realUpdate = store.update.bind(store);
    let n = 0;
    store.update = async (table, id, patch, expected) => {
      if (table === "settings" && expected !== undefined) await realUpdate(table, id, { value: String(++n) });
      return realUpdate(table, id, patch, expected);
    };
    try {
      expect(await attemptPin("2468", "0")).toEqual({ ok: false, reason: "retry" });
    } finally {
      store.update = realUpdate;
    }
    expect(await getSetting("pin_failed_count")).toBe("2");
  });

  it("the 5th wrong PIN signs out before resetting the count, so a failed reset can't hand out new tries", async () => {
    await setSetting("pin_failed_count", String(MAX_PIN_ATTEMPTS - 1));
    const store = await getStore();
    const realUpdate = store.update.bind(store);
    // The reset (an update to "0" without a conflict check) fails, like a Google 503.
    store.update = async (table, id, patch, expected) => {
      if (table === "settings" && patch.value === "0" && expected === undefined) throw new Error("google busy");
      return realUpdate(table, id, patch, expected);
    };
    try {
      await expect(attemptPin("1111", "0")).rejects.toThrow("google busy");
    } finally {
      store.update = realUpdate;
    }
    expect(await getSetting("session_epoch")).toBe("1");
    expect(await attemptPin("2468", "0")).toEqual({ ok: false, reason: "revoked" });
  });

  it("a missing count row is created and the try still counts", async () => {
    const store = await getStore();
    const row = (await store.list("settings")).find((r) => r.key === "pin_failed_count")!;
    await store.update("settings", row.id, { key: "something_else" });
    expect(await attemptPin("1111", "0")).toEqual({ ok: false, reason: "wrong", lockedOut: false, attemptsLeft: MAX_PIN_ATTEMPTS - 1 });
  });
});
