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

/** Whether the header is shaped like "Bearer lv_mcp_…" (checked before reading anything from Sheets). */
export function looksLikeMcpKey(authorization: string | null): boolean {
  const m = authorization ? /^Bearer\s+(\S+)$/i.exec(authorization.trim()) : null;
  return Boolean(m && KEY_RE.test(m[1]));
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

/** The key stops working after this long without a call from Claude. */
export const MCP_KEY_IDLE_DAYS = 30;

/** When the key expires: 30 days after its last use (or its creation, if never used). "" if unknown. */
export function mcpKeyExpiresAt(createdAt: string | null, lastUsedAt: string | null): string {
  const base = [createdAt, lastUsedAt].filter((v): v is string => Boolean(v) && !Number.isNaN(Date.parse(v!))).map(Date.parse);
  if (base.length === 0) return "";
  return new Date(Math.max(...base) + MCP_KEY_IDLE_DAYS * 86_400_000).toISOString();
}

export function mcpKeyExpired(createdAt: string | null, lastUsedAt: string | null, now = new Date()): boolean {
  const at = mcpKeyExpiresAt(createdAt, lastUsedAt);
  return at !== "" && Date.parse(at) <= now.getTime();
}
