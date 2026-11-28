import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { search } from "@/server/search/service";
import { getStore } from "@/server/store";

const query = z.object({
  q: z.string().trim().max(100).default(""),
  module: z.enum(["vault", "payments", "purchases", "memos", "todos"]).optional(),
});

/** GET /api/search?q=monitor[&module=purchases] -> matches across modules (never secret values). */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  const sp = req.nextUrl.searchParams;
  const { q, module } = query.parse({ q: sp.get("q") ?? "", module: sp.get("module") || undefined });
  if (q.length < 2) return NextResponse.json({ hits: [] });
  return NextResponse.json({ hits: await search(await getStore(), q, module) }, { headers: { "Cache-Control": "no-store" } });
});
