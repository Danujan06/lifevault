import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { vault } from "@/server/vault";
import { fieldInput } from "@/server/vault/model";

export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/vault/[id]/fields">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const field = await (await vault()).addField(id, fieldInput.parse(await readJson(req)));
  await audit("field.create", auditContextFrom(req), { entityType: "secure_field", entityId: field.id });
  return NextResponse.json({ field }, { status: 201 });
});
