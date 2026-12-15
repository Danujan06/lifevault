import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { registrationOptions } from "@/server/auth/passkeys";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { pinGate } from "@/server/vault/reveal";

/** Starts adding Face ID on this device. Needs the current PIN, so an unlocked phone left on a table can't add a stranger's face. */
export const POST = route(async (req: NextRequest) => {
  const { session } = await requireApi(req);
  const { pin } = z.object({ pin: z.string().max(12) }).parse(await readJson(req));
  // Counts towards the same lockout as the lock screen.
  const denied = await pinGate(req, true, pin, "passkey", {
    missingPinMessage: "Enter your PIN",
    wrongPinMessage: "PIN is wrong",
    deniedAction: "pin.failed",
    entityType: "passkey",
  });
  if (denied) return denied;
  const res = NextResponse.json({});
  const options = await registrationOptions(req, res, session);
  return NextResponse.json({ options }, { headers: res.headers });
});
