import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { ApiError, route } from "@/server/http";
import { appOrigin, notifications, pushMode } from "@/server/notifications";

/** Sends a test notification to every registered device. */
export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  if (pushMode() === "none") throw new ApiError(400, "BAD_REQUEST", "Notifications aren't set up on the server yet");
  const r = await (await notifications(appOrigin(req))).sendTest();
  await audit("push.test", auditContextFrom(req), { detail: `sent=${r.sent} failed=${r.failed}` });
  return NextResponse.json(r);
});
