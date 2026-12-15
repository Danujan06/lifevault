import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { hashMcpKey, newMcpKey } from "@/server/mcp/key";
import { appOrigin } from "@/server/notifications";
import { getSetting, setSetting } from "@/server/settings";

const noStore = { "Cache-Control": "no-store, private" };

/** GET: whether Claude is connected, when the key was made and last used, and the connector URL. */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json(
    {
      connected: Boolean(await getSetting("mcp_key_hash")),
      createdAt: (await getSetting("mcp_key_created_at")) ?? "",
      lastUsedAt: (await getSetting("mcp_last_used_at")) ?? "",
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
  const rotating = Boolean(await getSetting("mcp_key_hash"));
  const key = newMcpKey();
  await setSetting("mcp_key_hash", hashMcpKey(key));
  await setSetting("mcp_key_created_at", new Date().toISOString());
  await setSetting("mcp_last_used_at", "");
  await audit(rotating ? "mcp.key.rotated" : "mcp.key.created", auditContextFrom(req));
  return NextResponse.json({ key, url: `${appOrigin(req)}/api/mcp` }, { headers: noStore });
});

/** DELETE: disconnects Claude. Its next call gets 401. */
export const DELETE = route(async (req: NextRequest) => {
  await requireApi(req);
  await setSetting("mcp_key_hash", "");
  await setSetting("mcp_key_created_at", "");
  await setSetting("mcp_last_used_at", "");
  await audit("mcp.key.revoked", auditContextFrom(req));
  return NextResponse.json({ ok: true }, { headers: noStore });
});
