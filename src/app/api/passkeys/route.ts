import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { listPasskeys, removePasskey, toDTO } from "@/server/auth/passkeys";
import { requireApi } from "@/server/auth/session";
import { ApiError, readJson, route } from "@/server/http";

/** Face ID / passkey unlock: the devices that can unlock instead of the PIN. */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ passkeys: (await listPasskeys()).map(toDTO) });
});

export const DELETE = route(async (req: NextRequest) => {
  await requireApi(req);
  const { id } = z.object({ id: z.string().min(1).max(512) }).parse(await readJson(req));
  if (!(await removePasskey(id))) throw new ApiError(404, "NOT_FOUND", "Not found");
  await audit("passkey.remove", auditContextFrom(req));
  return NextResponse.json({ ok: true });
});
