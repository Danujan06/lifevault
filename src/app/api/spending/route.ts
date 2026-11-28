import { NextResponse, type NextRequest } from "next/server";
import { todayIso } from "@/lib/format";
import { requireApi } from "@/server/auth/session";
import { env } from "@/server/env";
import { route } from "@/server/http";
import { spendingSummary } from "@/server/spending";
import { getStore } from "@/server/store";

/** Payments + purchases by month for the last 12 months. */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  const summary = await spendingSummary(await getStore(), todayIso());
  return NextResponse.json({ ...summary, mainCurrency: env().LV_CURRENCY });
});
