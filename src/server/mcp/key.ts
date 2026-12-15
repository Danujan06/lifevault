import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The key Claude sends to /api/mcp. Created in Settings, shown once; only its SHA-256 is stored
 * (setting "mcp_key_hash"), so a leaked spreadsheet can't be used to connect.
 */
const PREFIX = "lv_mcp_";
const KEY_RE = /^lv_mcp_[A-Za-z0-9_-]{43}$/;

export function newMcpKey(): string {
  return PREFIX + randomBytes(32).toString("base64url");
}

export function hashMcpKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** Checks an Authorization header ("Bearer lv_mcp_…") against the stored hash, in constant time. */
export function mcpKeyMatches(authorization: string | null, storedHash: string | null): boolean {
  if (!storedHash || !/^[0-9a-f]{64}$/.test(storedHash) || !authorization) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  if (!m || !KEY_RE.test(m[1])) return false;
  const a = Buffer.from(hashMcpKey(m[1]), "hex");
  const b = Buffer.from(storedHash, "hex");
  return timingSafeEqual(a, b);
}
