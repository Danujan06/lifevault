import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { tasks } from "@/server/tasks";
import { taskInput } from "@/server/tasks/model";

const updateBody = z.object({ task: taskInput, expectedUpdatedAt: z.string().optional() });

export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/tasks/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  return NextResponse.json({ task: await (await tasks()).getTask(id) });
});

export const PUT = route(async (req: NextRequest, ctx: RouteContext<"/api/tasks/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { task, expectedUpdatedAt } = updateBody.parse(await readJson(req));
  const updated = await (await tasks()).updateTask(id, task, expectedUpdatedAt);
  await audit("task.update", auditContextFrom(req), { entityType: "task", entityId: id });
  return NextResponse.json({ task: updated });
});

export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/tasks/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  await (await tasks()).deleteTask(id);
  await audit("task.delete", auditContextFrom(req), { entityType: "task", entityId: id });
  return NextResponse.json({ ok: true });
});
