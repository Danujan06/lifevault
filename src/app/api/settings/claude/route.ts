import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { parseActivity } from "@/server/mcp/activity";
import { MCP_CATEGORIES, parseCategories } from "@/server/mcp/categories";
import { hashMcpKey, mcpKeyExpired, mcpKeyExpiresAt, newMcpKey } from "@/server/mcp/key";
import { appOrigin } from "@/server/notifications";
import { getSetting, setSetting } from "@/server/settings";

const noStore = { "Cache-Control": "no-store, private" };

/** GET: connection state, when the key expires, what Claude may see, and its recent calls. */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  // Fresh read first (it refreshes the cache for the reads below), so after Disconnect on another
  // server instance the card doesn't show "Connected" from a 30-second-old copy.
  const hasKey = Boolean(await getSetting("mcp_key_hash", { fresh: true }));
  const createdAt = (await getSetting("mcp_key_created_at")) ?? "";
  const lastUsedAt = (await getSetting("mcp_last_used_at")) ?? "";
  // Expiry is enforced when Claude next calls (which clears the hash but keeps created_at);
  // report it here straight away too. Disconnect clears created_at, so it never shows as expired.
  const expired = Boolean(createdAt) && mcpKeyExpired(createdAt, lastUsedAt);
  const connected = hasKey && !expired;
  return NextResponse.json(
    {
      connected,
      expired,
      enabled: (await getSetting("mcp_off")) !== "1",
      createdAt,
      lastUsedAt,
      expiresAt: connected ? mcpKeyExpiresAt(createdAt, lastUsedAt) : "",
      categories: parseCategories(await getSetting("mcp_categories")),
      activity: parseActivity(await getSetting("mcp_activity")),
      url: `${appOrigin(req)}/api/mcp`,
    },
    { headers: noStore },
  );
});

/**
 * POST: creates a key (any previous one stops working at once) and returns it ONCE.
 * Only its SHA-256 is stored.
 */
export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  // Fresh read first (it refreshes the cache for the reads below). An expired key that Claude
  // hasn't called with since doesn't count as a live connection.
  const rotating =
    Boolean(await getSetting("mcp_key_hash", { fresh: true })) &&
    !mcpKeyExpired(await getSetting("mcp_key_created_at"), await getSetting("mcp_last_used_at"));
  const key = newMcpKey();
  // A brand-new connection starts switched on, as after Disconnect. (An expired key is cleared by
  // the connector without touching the switch.) A new key for a live connection keeps the switch.
  if (!rotating) await setSetting("mcp_off", "");
  await setSetting("mcp_key_hash", hashMcpKey(key));
  await setSetting("mcp_key_created_at", new Date().toISOString());
  await setSetting("mcp_last_used_at", "");
  await audit(rotating ? "mcp.key.rotated" : "mcp.key.created", auditContextFrom(req));
  return NextResponse.json({ key, url: `${appOrigin(req)}/api/mcp` }, { headers: noStore });
});

const categoriesBody = z.object({ categories: z.object(Object.fromEntries(MCP_CATEGORIES.map((c) => [c, z.boolean()]))).strict() });

/** PUT: which kinds of items Claude may see. */
export const PUT = route(async (req: NextRequest) => {
  await requireApi(req);
  const { categories } = categoriesBody.parse(await readJson(req));
  const clean = parseCategories(JSON.stringify(categories));
  await setSetting("mcp_categories", JSON.stringify(clean));
  const on = MCP_CATEGORIES.filter((c) => clean[c]).join(",") || "none";
  await audit("mcp.categories", auditContextFrom(req), { detail: on });
  return NextResponse.json({ categories: clean }, { headers: noStore });
});

const enabledBody = z.object({ enabled: z.boolean() }).strict();

/**
 * PATCH: the on/off switch. Off refuses every call from Claude (403) but keeps the key, so turning
 * it back on needs no new setup. Separate from Disconnect, which throws the key away.
 */
export const PATCH = route(async (req: NextRequest) => {
  await requireApi(req);
  const { enabled } = enabledBody.parse(await readJson(req));
  await setSetting("mcp_off", enabled ? "" : "1");
  await audit(enabled ? "mcp.enabled" : "mcp.disabled", auditContextFrom(req));
  return NextResponse.json({ enabled }, { headers: noStore });
});

/** DELETE: disconnects Claude. Its next call gets 401. */
export const DELETE = route(async (req: NextRequest) => {
  await requireApi(req);
  await setSetting("mcp_key_hash", "");
  await setSetting("mcp_key_created_at", "");
  await setSetting("mcp_last_used_at", "");
  await setSetting("mcp_activity", "");
  await setSetting("mcp_off", "");
  await audit("mcp.key.revoked", auditContextFrom(req));
  return NextResponse.json({ ok: true }, { headers: noStore });
});
