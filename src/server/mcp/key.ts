import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Spike only: the connector key comes from LV_MCP_KEY. The full version stores a hash in
 * settings and manages it from the Settings page (docs/plans/claude-connector.md, step 2).
 */
export function mcpKeyMatches(authorization: string | null, expected = process.env.LV_MCP_KEY): boolean {
  if (!expected || expected.length < 32 || !authorization) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  if (!m) return false;
  const a = createHash("sha256").update(m[1]).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
