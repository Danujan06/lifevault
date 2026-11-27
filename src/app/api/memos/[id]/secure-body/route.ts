import type { NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { memos } from "@/server/memos";
import { parseReveal, secretResponse } from "@/server/vault/reveal";

/** POST -> { value }: decrypts a memo's secure text (unlocked session required, audit-logged). */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/memos/[id]/secure-body">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { purpose } = await parseReveal(req);
  const value = await (await memos()).revealSecureBody(id);
  await audit(purpose === "copy" ? "secret.copy" : "secret.reveal", auditContextFrom(req), {
    entityType: "memo",
    entityId: id,
    detail: "secure text",
  });
  return secretResponse(value);
});
