import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { vault } from "@/server/vault";
import { fieldUpdate } from "@/server/vault/model";
import { pinGate } from "@/server/vault/reveal";

const fieldUpdateBody = fieldUpdate.extend({ pin: z.string().max(12).optional() });

export const PUT = route(async (req: NextRequest, ctx: RouteContext<"/api/fields/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { pin, ...update } = fieldUpdateBody.parse(await readJson(req));
  const v = await vault();
  // Turning off "Ask for PIN" would let the value be revealed without the PIN, so it needs the PIN itself.
  if (update.requirePin === false) {
    const current = await v.getField(id);
    const denied = await pinGate(req, current.requirePin, pin, id, { missingPinMessage: "Enter your PIN to turn off this protection" });
    if (denied) return denied;
  }
  const field = await v.updateField(id, update);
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
