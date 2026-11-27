import { NextResponse, type NextRequest } from "next/server";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";

/** Keeps the PIN-unlock window open while the user is active (the proxy slides the cookie). */
export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  return new NextResponse(null, { status: 204 });
});
