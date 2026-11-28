import { NextResponse, type NextRequest } from "next/server";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { pushMode, vapidPublicKey } from "@/server/notifications";

/** The VAPID public key the browser subscribes with (null when push isn't configured). */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ publicKey: vapidPublicKey(), mode: pushMode() });
});
