import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  cellAad,
  decryptBytes,
  decryptString,
  DecryptionError,
  encryptBytes,
  encryptString,
  isEncrypted,
  keyIdOf,
  parseKeyring,
} from "@/server/crypto/aead";

const k = () => randomBytes(32).toString("base64");

describe("parseKeyring", () => {
  it("parses multiple keys and selects the active one", () => {
    const ring = parseKeyring(`old:${k()}, new:${k()}`, "new");
    expect(ring.activeId).toBe("new");
    expect([...ring.keys.keys()]).toEqual(["old", "new"]);
  });

  it("rejects wrong key length, bad ids, duplicates and a missing active key", () => {
    expect(() => parseKeyring(`a:${randomBytes(16).toString("base64")}`, "a")).toThrow(/32 bytes/);
    expect(() => parseKeyring(`bad id:${k()}`, "bad id")).toThrow(/id must match/);
    expect(() => parseKeyring(`a:${k()},a:${k()}`, "a")).toThrow(/Duplicate/);
    expect(() => parseKeyring(`a:${k()}`, "b")).toThrow(/not in the keyring/);
    expect(() => parseKeyring(`nocolon`, "a")).toThrow(/Malformed/);
  });
});

describe("encryptString / decryptString", () => {
  const ring = parseKeyring(`k1:${k()}`, "k1");
  const aad = cellAad("secure_fields", "value", "row-1");

  it("round-trips unicode text", () => {
    const token = encryptString("TIN 123-456 · ශ්‍රී ලංකා", aad, ring);
    expect(isEncrypted(token)).toBe(true);
    expect(token).toMatch(/^enc:v1:k1:/);
    expect(token).not.toContain("123-456");
    expect(decryptString(token, aad, ring)).toBe("TIN 123-456 · ශ්‍රී ලංකා");
  });

  it("uses a fresh nonce each time", () => {
    expect(encryptString("same", aad, ring)).not.toBe(encryptString("same", aad, ring));
  });

  it("fails when the value is moved to another row or column (AAD binding)", () => {
    const token = encryptString("secret", aad, ring);
    expect(() => decryptString(token, cellAad("secure_fields", "value", "row-2"), ring)).toThrow(DecryptionError);
    expect(() => decryptString(token, cellAad("secure_fields", "label", "row-1"), ring)).toThrow(DecryptionError);
  });

  it("fails on tampering", () => {
    const token = encryptString("secret", aad, ring);
    const payload = Buffer.from(token.split(":")[3], "base64");
    payload[payload.length - 20] ^= 0x01;
    const tampered = `enc:v1:k1:${payload.toString("base64")}`;
    expect(() => decryptString(tampered, aad, ring)).toThrow(DecryptionError);
  });

  it("fails with the wrong key and with unknown key ids", () => {
    const token = encryptString("secret", aad, ring);
    const other = parseKeyring(`k1:${k()}`, "k1");
    expect(() => decryptString(token, aad, other)).toThrow(DecryptionError);
    expect(() => decryptString(token.replace("enc:v1:k1:", "enc:v1:zz:"), aad, ring)).toThrow(/Unknown key id/);
  });

  it("still decrypts values written with an older key after rotation", () => {
    const oldKey = k();
    const before = parseKeyring(`k1:${oldKey}`, "k1");
    const token = encryptString("policy 77", aad, before);
    const after = parseKeyring(`k1:${oldKey},k2:${k()}`, "k2");
    expect(keyIdOf(token)).toBe("k1");
    expect(decryptString(token, aad, after)).toBe("policy 77");
    expect(keyIdOf(encryptString("new", aad, after))).toBe("k2");
  });

  it("refuses plaintext and malformed tokens", () => {
    expect(() => decryptString("hello", aad, ring)).toThrow(DecryptionError);
    expect(() => decryptString("enc:v1:nokey", aad, ring)).toThrow(DecryptionError);
    expect(() => decryptString("enc:v1:k1:AAAA", aad, ring)).toThrow(DecryptionError);
  });
});

describe("encryptBytes / decryptBytes", () => {
  it("round-trips binary data (attachments)", () => {
    const ring = parseKeyring(`k1:${k()}`, "k1");
    const data = randomBytes(100_000);
    const { keyId, payload } = encryptBytes(data, "attachments:file:a1", ring);
    expect(decryptBytes(payload, keyId, "attachments:file:a1", ring).equals(data)).toBe(true);
  });
});
