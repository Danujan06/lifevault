import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { syncVaultExpiry } from "@/server/payments";
import { vault } from "@/server/vault";
import { recordInput } from "@/server/vault/model";

const updateBody = z.object({ record: recordInput, expectedUpdatedAt: z.string().optional() });

export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/vault/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  return NextResponse.json(await (await vault()).getRecord(id));
});

export const PUT = route(async (req: NextRequest, ctx: RouteContext<"/api/vault/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { record, expectedUpdatedAt } = updateBody.parse(await readJson(req));
  const updated = await (await vault()).updateRecord(id, record, expectedUpdatedAt);
  await syncVaultExpiry(id);
  await audit("vault.update", auditContextFrom(req), { entityType: "vault_record", entityId: id });
  return NextResponse.json({ record: updated });
});

export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/vault/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  await (await vault()).deleteRecord(id);
  await syncVaultExpiry(id);
  await audit("vault.delete", auditContextFrom(req), { entityType: "vault_record", entityId: id });
  return NextResponse.json({ ok: true });
});
