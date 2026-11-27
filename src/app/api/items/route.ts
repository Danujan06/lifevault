import { NextResponse, type NextRequest } from "next/server";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { purchases } from "@/server/purchases";

/** Every purchased item with warranty status (the inventory). Filtering happens in the browser. */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ items: await (await purchases()).listItems() });
});
