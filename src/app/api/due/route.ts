import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { payments } from "@/server/payments";
import { isValidIso } from "@/server/reminders/dates";

const range = z.object({ from: z.string().refine(isValidIso), to: z.string().refine(isValidIso) }).refine((r) => r.from <= r.to);

/** GET /api/due?from=YYYY-MM-DD&to=YYYY-MM-DD -> timeline items in that range (calendar). */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  const { from, to } = range.parse({ from: req.nextUrl.searchParams.get("from"), to: req.nextUrl.searchParams.get("to") });
  return NextResponse.json({ items: await (await payments()).listDue(from, to) });
});
