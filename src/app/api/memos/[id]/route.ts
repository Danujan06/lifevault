import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { memos } from "@/server/memos";
import { memoInput } from "@/server/memos/model";
import { OWNER_MEMO } from "@/server/memos/service";
import { vault } from "@/server/vault";

const updateBody = z.object({ memo: memoInput, expectedUpdatedAt: z.string().optional() });

export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/memos/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const memo = await (await memos()).getMemo(id);
  const attachments = await (await vault()).listAttachments(OWNER_MEMO, [id]);
  return NextResponse.json({ memo, attachments });
});

export const PUT = route(async (req: NextRequest, ctx: RouteContext<"/api/memos/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { memo, expectedUpdatedAt } = updateBody.parse(await readJson(req));
  const updated = await (await memos()).updateMemo(id, memo, expectedUpdatedAt);
  await audit("memo.update", auditContextFrom(req), { entityType: "memo", entityId: id });
  return NextResponse.json({ memo: updated });
});

export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/memos/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { attachmentIds } = await (await memos()).deleteMemo(id);
  const auditCtx = auditContextFrom(req);
  await audit("memo.delete", auditCtx, { entityType: "memo", entityId: id });
  for (const a of attachmentIds) await audit("attachment.delete", auditCtx, { entityType: "attachment", entityId: a, detail: "with memo" });
  return NextResponse.json({ ok: true });
});
