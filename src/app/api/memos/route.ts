import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { memos } from "@/server/memos";
import { memoInput } from "@/server/memos/model";

export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ memos: await (await memos()).listMemos() });
});

export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const input = memoInput.parse(await readJson(req));
  const created = await (await memos()).createMemo(input);
  await audit("memo.create", auditContextFrom(req), { entityType: "memo", entityId: created.id });
  return NextResponse.json({ memo: created }, { status: 201 });
});
