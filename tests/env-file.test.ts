import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { setEnvVars } from "../scripts/lib/env-file";

describe("setEnvVars", () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("fills commented placeholders, replaces existing values and appends new ones", () => {
    dir = mkdtempSync(join(tmpdir(), "lv-env-"));
    const file = join(dir, ".env.local");
    writeFileSync(file, "A=1\n# GOOGLE_REFRESH_TOKEN=\nB=2\n");
    setEnvVars({ GOOGLE_REFRESH_TOKEN: "x1", LV_SPREADSHEET_ID: "s1" }, file);
    setEnvVars({ GOOGLE_REFRESH_TOKEN: "x2" }, file);
    expect(readFileSync(file, "utf8")).toBe("A=1\nGOOGLE_REFRESH_TOKEN=x2\nB=2\nLV_SPREADSHEET_ID=s1\n");
  });

  it("creates the file if missing and rejects multi-line values", () => {
    dir = mkdtempSync(join(tmpdir(), "lv-env-"));
    const file = join(dir, ".env.local");
    setEnvVars({ A: "1" }, file);
    expect(readFileSync(file, "utf8")).toBe("A=1\n");
    expect(() => setEnvVars({ B: "x\ny" }, file)).toThrow(/single line/);
  });
});
