import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { vault } from "@/server/vault";
import { fieldUpdate } from "@/server/vault/model";

export const PUT = route(async (req: NextRequest, ctx: RouteContext<"/api/fields/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const field = await (await vault()).updateField(id, fieldUpdate.parse(await readJson(req)));
  await audit("field.update", auditContextFrom(req), { entityType: "secure_field", entityId: id });
  return NextResponse.json({ field });
});

export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/fields/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  await (await vault()).deleteField(id);
  await audit("field.delete", auditContextFrom(req), { entityType: "secure_field", entityId: id });
  return NextResponse.json({ ok: true });
});
