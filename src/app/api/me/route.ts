import { NextResponse, type NextRequest } from "next/server";
import { requireApi } from "@/server/auth/session";
import { env } from "@/server/env";
import { route } from "@/server/http";
import { getStore } from "@/server/store";

export const GET = route(async (req: NextRequest) => {
  const { session } = await requireApi(req);
  const e = env();
  const store = await getStore();
  return NextResponse.json(
    {
      email: session.email,
      store: store.kind,
      timezone: e.LV_TIMEZONE,
      currency: e.LV_CURRENCY,
      pinIdleMinutes: e.LV_PIN_IDLE_MINUTES,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
