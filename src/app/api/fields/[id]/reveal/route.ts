import type { NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { vault } from "@/server/vault";
import { parseReveal, pinGate, secretResponse } from "@/server/vault/reveal";

/** POST { pin?, purpose: "reveal" | "copy" } -> { value }. Every call is audit-logged. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/fields/[id]/reveal">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { pin, purpose } = await parseReveal(req);
  const v = await vault();
  const field = await v.getField(id);
  const denied = await pinGate(req, field.requirePin, pin, id);
  if (denied) return denied;
  const value = await v.revealField(id);
  await audit(purpose === "copy" ? "secret.copy" : "secret.reveal", auditContextFrom(req), {
    entityType: "secure_field",
    entityId: id,
    detail: field.label,
  });
  return secretResponse(value);
});
