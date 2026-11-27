import type { NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { vault } from "@/server/vault";
import { parseReveal, secretResponse } from "@/server/vault/reveal";

/** POST -> { value }: decrypts a record's secure notes (unlocked session required, audit-logged). */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/vault/[id]/secure-notes">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { purpose } = await parseReveal(req);
  const value = await (await vault()).revealSecureNotes(id);
  await audit(purpose === "copy" ? "secret.copy" : "secret.reveal", auditContextFrom(req), {
    entityType: "vault_record",
    entityId: id,
    detail: "secure notes",
  });
  return secretResponse(value);
});
