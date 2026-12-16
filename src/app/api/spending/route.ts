import { after, NextResponse, type NextRequest } from "next/server";
import { latestFx, rateOn } from "@/lib/fx";
import { todayIso } from "@/lib/format";
import { requireApi } from "@/server/auth/session";
import { env } from "@/server/env";
import { fxColumn, fxStale, readFx, refreshFx } from "@/server/fx";
import { route } from "@/server/http";
import { spendingSummary } from "@/server/spending";
import { getStore } from "@/server/store";

/**
 * Payments + purchases by month for the last 12 months. Other currencies are converted to LKR at
 * Sampath Bank's rate of the day they were paid (the column chosen in Settings).
 */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  const today = todayIso();
  const mainCurrency = env().LV_CURRENCY;
  // Sampath quotes rates in LKR, so they only help when that's the main currency.
  const useFx = mainCurrency === "LKR";
  const fx = useFx ? await readFx() : null;
  // Never hold the page up for the bank: answer with the rates known, refresh in the background.
  if (fx && fxStale(fx)) after(() => refreshFx(today).then(() => undefined, (err) => console.error(`fx refresh failed: ${(err as Error)?.name ?? "error"}`)));
  const column = await fxColumn();
  const history = fx?.history ?? [];
  const summary = await spendingSummary(await getStore(), today, {
    convert: history.length ? { to: "LKR", rate: (c, d) => rateOn(history, c, d, column) } : undefined,
  });
  const latest = fx ? latestFx(fx) : null;
  return NextResponse.json({ ...summary, mainCurrency, fx: latest ? { column, date: latest.date } : null });
});
