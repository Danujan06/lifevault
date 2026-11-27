import { NextResponse, type NextRequest } from "next/server";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { payments } from "@/server/payments";

/** Overdue + due within 14 days (snoozed items hidden until their date). */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ attention: await (await payments()).attention() });
});
