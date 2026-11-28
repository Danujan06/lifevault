import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { appOrigin } from "@/server/notifications";
import { hashToken, newIcsToken } from "@/server/notifications/ics";
import { setSetting } from "@/server/settings";

/**
 * POST: creates a new secret calendar URL (any previous one stops working) and returns it
 * ONCE; only its SHA-256 is stored. DELETE: turns the feed off.
 */
export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const token = newIcsToken();
  await setSetting("ics_token_hash", hashToken(token));
  await setSetting("ics_created_at", new Date().toISOString());
  await audit("ics.rotate", auditContextFrom(req));
  const url = `${appOrigin(req)}/api/ics/${token}`;
  return NextResponse.json({ url, webcal: url.replace(/^https?:/, "webcal:") }, { headers: { "Cache-Control": "no-store, private" } });
});

export const DELETE = route(async (req: NextRequest) => {
  await requireApi(req);
  await setSetting("ics_token_hash", "");
  await setSetting("ics_created_at", "");
  await audit("ics.revoke", auditContextFrom(req));
  return NextResponse.json({ ok: true });
});
