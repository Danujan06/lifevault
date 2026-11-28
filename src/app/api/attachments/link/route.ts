import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { vault } from "@/server/vault";
import { OWNER_TYPES } from "@/server/vault/model";

const body = z.object({
  ownerType: z.enum(OWNER_TYPES),
  ownerId: z.string().uuid(),
  url: z.string().trim().min(1, "Enter a web address").max(2000),
  title: z.string().trim().max(120).default(""),
  acknowledgeWarnings: z.boolean().default(false),
});

/** POST { ownerType, ownerId, url, title? } saves a web link next to that owner's files. */
export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const b = body.parse(await readJson(req));
  const link = await (await vault()).addLink(b);
  // The address itself isn't logged (it may carry private tokens); the host is enough.
  const host = (() => {
    try {
      return new URL(link.url).hostname;
    } catch {
      return "";
    }
  })();
  await audit("attachment.link", auditContextFrom(req), { entityType: "attachment", entityId: link.id, detail: host });
  return NextResponse.json({ attachment: link }, { status: 201 });
});
