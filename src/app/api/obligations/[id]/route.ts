import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { payments } from "@/server/payments";
import { obligationInput } from "@/server/payments/model";

const updateBody = z.object({ obligation: obligationInput, expectedUpdatedAt: z.string().optional() });

export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/obligations/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  return NextResponse.json(await (await payments()).getObligation(id));
});

export const PUT = route(async (req: NextRequest, ctx: RouteContext<"/api/obligations/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { obligation, expectedUpdatedAt } = updateBody.parse(await readJson(req));
  const updated = await (await payments()).updateObligation(id, obligation, expectedUpdatedAt);
  await audit("obligation.update", auditContextFrom(req), { entityType: "obligation", entityId: id });
  return NextResponse.json({ obligation: updated });
});

export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/obligations/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  await (await payments()).deleteObligation(id);
  await audit("obligation.delete", auditContextFrom(req), { entityType: "obligation", entityId: id });
  return NextResponse.json({ ok: true });
});
