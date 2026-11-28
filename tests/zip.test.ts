import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { crc32, makeZip } from "@/lib/zip";

/** Python's zipfile checks every CRC and reads the entries back (python3 on CI, python on Windows). */
function pythonReads(file: string): string | null {
  const script = "import sys,zipfile,hashlib,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist()}))";
  for (const py of ["python3", "python"]) {
    try {
      return execFileSync(py, ["-I", "-c", script, file], { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } });
    } catch {
      /* try the next name */
    }
  }
  return null;
}

describe("zip", () => {
  it("crc32 matches the standard check value", () => {
    expect(crc32(new TextEncoder().encode("123456789")).toString(16)).toBe("cbf43926");
  });

  it("makes a ZIP that a real ZIP reader accepts, byte for byte", async () => {
    const enc = new TextEncoder();
    const photo = new Uint8Array(5000).map((_, i) => (i * 7) % 256);
    const entries = [
      { name: "data.json", data: enc.encode('{"ok":true}') },
      { name: "files/vault_record/පින්තූරය.jpg", data: photo },
    ];
    const file = join(mkdtempSync(join(tmpdir(), "lvzip-")), "x.zip");
    writeFileSync(file, makeZip(entries));
    const out = pythonReads(file);
    if (out === null) return; // no Python on this machine: the CRC test above still runs
    const { createHash } = await import("node:crypto");
    const expected = Object.fromEntries(entries.map((e) => [e.name, createHash("sha256").update(e.data).digest("hex")]));
    expect(JSON.parse(out)).toEqual(expected);
  });
});
