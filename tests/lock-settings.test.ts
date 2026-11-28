import { describe, expect, it } from "vitest";
import { deviceKind, lockSettingsInput } from "@/server/lock-settings";

describe("auto-lock settings", () => {
  it("phones and tablets use the phone profile; desktops the computer one", () => {
    expect(deviceKind("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148")).toBe("phone");
    expect(deviceKind("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36")).toBe("phone");
    expect(deviceKind("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36")).toBe("computer");
    expect(deviceKind(null)).toBe("computer");
  });

  it("only the listed times are accepted", () => {
    const ok = { phone: { idleMinutes: 10, awaySeconds: -1 }, computer: { idleMinutes: 5, awaySeconds: 0 } };
    expect(lockSettingsInput.parse(ok)).toEqual(ok);
    expect(lockSettingsInput.safeParse({ ...ok, phone: { idleMinutes: 7, awaySeconds: 30 } }).success).toBe(false);
    expect(lockSettingsInput.safeParse({ ...ok, computer: { idleMinutes: 5, awaySeconds: 45 } }).success).toBe(false);
  });
});
