import { NextResponse, type NextRequest } from "next/server";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { vault } from "@/server/vault";

/** Pinned secure fields for the dashboard, masked. Values are fetched one at a time via /reveal. */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ pinned: await (await vault()).listPinned() });
});
