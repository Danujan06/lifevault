import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { checkPin } from "@/server/auth/pin";
import { registrationOptions } from "@/server/auth/passkeys";
import { requireApi } from "@/server/auth/session";
import { ApiError, readJson, route } from "@/server/http";

/** Starts adding Face ID on this device. Needs the current PIN, so an unlocked phone left on a table can't add a stranger's face. */
export const POST = route(async (req: NextRequest) => {
  const { session } = await requireApi(req);
  const { pin } = z.object({ pin: z.string().max(12) }).parse(await readJson(req));
  if (!(await checkPin(pin))) throw new ApiError(400, "WRONG_PIN", "PIN is wrong");
  const res = NextResponse.json({});
  const options = await registrationOptions(req, res, session);
  return NextResponse.json({ options }, { headers: res.headers });
});
