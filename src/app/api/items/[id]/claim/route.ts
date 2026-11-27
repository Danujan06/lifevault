import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { purchases } from "@/server/purchases";
import { claimInput } from "@/server/purchases/model";

/** POST { claimedOn: "YYYY-MM-DD" | null } records or withdraws a warranty claim. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/items/[id]/claim">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { claimedOn } = claimInput.parse(await readJson(req));
  const item = await (await purchases()).claimItem(id, claimedOn);
  await audit(claimedOn ? "item.claim" : "item.unclaim", auditContextFrom(req), {
    entityType: "purchase_item",
    entityId: id,
    detail: claimedOn ? `on ${claimedOn}` : "",
  });
  return NextResponse.json({ item });
});
