import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { appOrigin, minimalNotifications, notifications, pushMode } from "@/server/notifications";
import { getSetting, setSetting } from "@/server/settings";

const body = z.object({ minimal: z.boolean() });

/** Notification settings plus a preview of what today's digest would list. */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  const svc = await notifications(appOrigin(req));
  const [devices, today] = await Promise.all([svc.listDevices(), svc.digestItems()]);
  return NextResponse.json({
    minimal: await minimalNotifications(),
    pushMode: pushMode(),
    devices,
    todayCount: today.length,
    calendarFeed: { enabled: Boolean(await getSetting("ics_token_hash")), createdAt: (await getSetting("ics_created_at")) ?? "" },
  });
});

export const PUT = route(async (req: NextRequest) => {
  await requireApi(req);
  const { minimal } = body.parse(await readJson(req));
  await setSetting("minimal_notifications", String(minimal));
  await audit("notifications.settings", auditContextFrom(req), { detail: `minimal=${minimal}` });
  return NextResponse.json({ minimal });
});
