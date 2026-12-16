import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { FX_COLUMNS, latestFx, type FxState } from "@/lib/fx";
import { todayIso } from "@/lib/format";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { env } from "@/server/env";
import { fxColumn, fxStale, readFx, refreshFx, SAMPATH_URL, setManualRates } from "@/server/fx";
import { readJson, route } from "@/server/http";
import { setSetting } from "@/server/settings";

async function view(s: FxState) {
  return {
    source: "Sampath Bank",
    sourceUrl: "https://www.sampath.lk/rates-and-charges?activeTab=exchange-rates",
    feedUrl: SAMPATH_URL,
    enabled: env().LV_CURRENCY === "LKR",
    column: await fxColumn(),
    checkedAt: s.checkedAt,
    attemptedAt: s.attemptedAt,
    lastError: s.lastError,
    latest: latestFx(s),
    previous: s.history.at(-2) ?? null,
  };
}
export type FxView = Awaited<ReturnType<typeof view>>;

/** The exchange rates in use, refreshed first if they're old. */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  let s = await readFx();
  if (env().LV_CURRENCY === "LKR" && fxStale(s)) {
    // With rates already known, answer now and refresh in the background; the first time, wait.
    if (s.history.length) after(() => refreshFx(todayIso()).then(() => undefined, (err) => console.error(`fx refresh failed: ${(err as Error)?.name ?? "error"}`)));
    else s = await refreshFx(todayIso());
  }
  return NextResponse.json(await view(s));
});

/** "Refresh now": ask the bank even if the rates are fresh. */
export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const s = await refreshFx(todayIso(), { force: true });
  await audit("fx.refresh", auditContextFrom(req), { detail: s.lastError || "ok" });
  return NextResponse.json(await view(s));
});

const rate = z.number().positive().max(1_000_000);
const body = z.union([
  z.object({ column: z.enum(FX_COLUMNS.map((c) => c.id) as [string, ...string[]]) }),
  z.object({ currency: z.literal("USD"), rates: z.tuple([rate, rate, rate]) }),
]);

/** Which of Sampath's columns converts amounts into LKR, or today's USD rates typed in by hand. */
export const PUT = route(async (req: NextRequest) => {
  await requireApi(req);
  const b = body.parse(await readJson(req));
  if ("column" in b) {
    await setSetting("fx_column", b.column);
    await audit("fx.column", auditContextFrom(req), { detail: b.column });
    return NextResponse.json(await view(await readFx()));
  }
  const s = await setManualRates(todayIso(), b.currency, b.rates);
  await audit("fx.manual", auditContextFrom(req), { detail: `${b.currency} ${b.rates.join("/")}` });
  return NextResponse.json(await view(s));
});
