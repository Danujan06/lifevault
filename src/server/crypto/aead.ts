import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM field encryption with a versioned keyring.
 *
 * Text format:  enc:v1:<keyId>:<base64(nonce(12) | ciphertext | tag(16))>
 * AAD binds a ciphertext to where it lives (e.g. "secure_fields:value:<row id>"),
 * so a value copied into another row or column fails to decrypt.
 */

const PREFIX = "enc:v1:";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

export interface Keyring {
  activeId: string;
  keys: ReadonlyMap<string, Buffer>;
}

export class DecryptionError extends Error {
  constructor(message = "Unable to decrypt value") {
    super(message);
    this.name = "DecryptionError";
  }
}

/** Parses "id1:base64,id2:base64" into a keyring. Every key must be exactly 32 bytes. */
export function parseKeyring(spec: string, activeId: string): Keyring {
  const keys = new Map<string, Buffer>();
  for (const part of spec.split(",").map((p) => p.trim()).filter(Boolean)) {
    const idx = part.indexOf(":");
    if (idx <= 0) throw new Error("Malformed master key entry (expected id:base64)");
    const id = part.slice(0, idx);
    if (!KEY_ID_RE.test(id)) throw new Error("Master key id must match [A-Za-z0-9_-]{1,32}");
    const key = Buffer.from(part.slice(idx + 1), "base64");
    if (key.length !== 32) throw new Error(`Master key '${id}' must decode to 32 bytes`);
    if (keys.has(id)) throw new Error(`Duplicate master key id '${id}'`);
    keys.set(id, key);
  }
  if (!keys.has(activeId)) throw new Error(`Active key id '${activeId}' is not in the keyring`);
  return { activeId, keys };
}

export function isEncrypted(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function encryptBytes(plain: Buffer, aad: string, ring: Keyring): { keyId: string; payload: Buffer } {
  const key = ring.keys.get(ring.activeId)!;
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { keyId: ring.activeId, payload: Buffer.concat([nonce, ct, cipher.getAuthTag()]) };
}

export function decryptBytes(payload: Buffer, keyId: string, aad: string, ring: Keyring): Buffer {
  const key = ring.keys.get(keyId);
  if (!key) throw new DecryptionError(`Unknown key id '${keyId}'`);
  if (payload.length < NONCE_BYTES + TAG_BYTES) throw new DecryptionError("Ciphertext too short");
  const nonce = payload.subarray(0, NONCE_BYTES);
  const tag = payload.subarray(payload.length - TAG_BYTES);
  const ct = payload.subarray(NONCE_BYTES, payload.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
  } catch {
    throw new DecryptionError();
  }
}

export function encryptString(plain: string, aad: string, ring: Keyring): string {
  const { keyId, payload } = encryptBytes(Buffer.from(plain, "utf8"), aad, ring);
  return `${PREFIX}${keyId}:${payload.toString("base64")}`;
}

export function decryptString(token: string, aad: string, ring: Keyring): string {
  if (!isEncrypted(token)) throw new DecryptionError("Value is not encrypted");
  const rest = token.slice(PREFIX.length);
  const idx = rest.indexOf(":");
  if (idx <= 0) throw new DecryptionError("Malformed ciphertext");
  const keyId = rest.slice(0, idx);
  const payload = Buffer.from(rest.slice(idx + 1), "base64");
  return decryptBytes(payload, keyId, aad, ring).toString("utf8");
}

/** Which key encrypted this value (used by the rotation script). */
export function keyIdOf(token: string): string | null {
  if (!isEncrypted(token)) return null;
  const rest = token.slice(PREFIX.length);
  const idx = rest.indexOf(":");
  return idx > 0 ? rest.slice(0, idx) : null;
}

/** Builds the AAD string for a stored cell. */
export function cellAad(table: string, column: string, rowId: string): string {
  return `${table}:${column}:${rowId}`;
}
