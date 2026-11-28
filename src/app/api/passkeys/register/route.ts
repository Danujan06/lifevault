import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { audit, auditContextFrom } from "@/server/audit";
import { clearChallenge, finishRegistration } from "@/server/auth/passkeys";
import { requireApi } from "@/server/auth/session";
import { ApiError, readJson, route } from "@/server/http";

const body = z.object({ response: z.looseObject({ id: z.string(), type: z.string() }), name: z.string().max(60).default("") });

export const POST = route(async (req: NextRequest) => {
  const { session } = await requireApi(req);
  const { response, name } = body.parse(await readJson(req));
  const passkey = await finishRegistration(req, session.sid, response as unknown as RegistrationResponseJSON, name);
  if (!passkey) throw new ApiError(400, "BAD_REQUEST", "Couldn't turn on Face ID. Try again.");
  await audit("passkey.add", auditContextFrom(req));
  const res = NextResponse.json({ passkey });
  clearChallenge(res);
  return res;
});
