import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { ApiError, readJson, route } from "@/server/http";
import { appOrigin, notifications } from "@/server/notifications";
import { isPushEndpoint } from "@/server/notifications/push";

const subscribeBody = z.object({
  endpoint: z.string().url().max(1000).refine(isPushEndpoint, "Not a browser push service"),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{40,200}={0,2}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{10,60}={0,2}$/),
  }),
  deviceLabel: z.string().trim().max(60).default("This device"),
});
const removeBody = z.union([z.object({ endpoint: z.string().max(1000) }), z.object({ id: z.string().uuid() })]);

export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ devices: await (await notifications(appOrigin(req))).listDevices() });
});

export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const b = subscribeBody.parse(await readJson(req));
  const device = await (await notifications(appOrigin(req))).subscribe({ endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth, label: b.deviceLabel });
  await audit("push.subscribe", auditContextFrom(req), {
    entityType: "push_subscription",
    entityId: device.id,
    detail: `${device.service}${device.replaced ? ` replaced=${device.replaced}` : ""}`,
  });
  return NextResponse.json({ device }, { status: 201 });
});

export const DELETE = route(async (req: NextRequest) => {
  await requireApi(req);
  const b = removeBody.parse(await readJson(req));
  const ok = await (await notifications(appOrigin(req))).unsubscribe(b);
  if (!ok) throw new ApiError(404, "NOT_FOUND", "Not found");
  await audit("push.unsubscribe", auditContextFrom(req), { entityType: "push_subscription", entityId: "id" in b ? b.id : "" });
  return NextResponse.json({ ok: true });
});
