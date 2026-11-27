import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { payments } from "@/server/payments";
import { isValidIso } from "@/server/reminders/dates";

const action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("pay"),
    paidOn: z.string().refine(isValidIso, "Not a real date"),
    amount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Use a number like 4500 or 4500.50"),
    note: z.string().max(1000).default(""),
    acknowledgeWarnings: z.boolean().default(false),
  }),
  z.object({ action: z.literal("done") }),
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("snooze"), until: z.string().refine(isValidIso, "Not a real date") }),
  z.object({ action: z.literal("reopen") }),
]);

export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/due/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  return NextResponse.json(await (await payments()).getDue(id));
});

/** POST { action: "pay" | "done" | "skip" | "snooze" | "reopen", ... } */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/due/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const body = action.parse(await readJson(req));
  const svc = await payments();
  const auditCtx = auditContextFrom(req);
  const meta = { entityType: "due_item", entityId: id };
  switch (body.action) {
    case "pay": {
      const payment = await svc.pay(id, body);
      await audit("due.pay", auditCtx, meta);
      return NextResponse.json({ payment });
    }
    case "done":
    case "skip": {
      const item = await svc.resolve(id, body.action === "done" ? "DONE" : "SKIPPED");
      await audit(body.action === "done" ? "due.done" : "due.skip", auditCtx, meta);
      return NextResponse.json({ item });
    }
    case "snooze": {
      const item = await svc.snooze(id, body.until);
      await audit("due.snooze", auditCtx, { ...meta, detail: `until ${body.until}` });
      return NextResponse.json({ item });
    }
    case "reopen": {
      const item = await svc.reopen(id);
      await audit("due.reopen", auditCtx, meta);
      return NextResponse.json({ item });
    }
  }
});
