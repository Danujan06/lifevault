import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { tasks } from "@/server/tasks";
import { taskInput } from "@/server/tasks/model";

export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ tasks: await (await tasks()).listTasks() });
});

export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const input = taskInput.parse(await readJson(req));
  const created = await (await tasks()).createTask(input);
  await audit("task.create", auditContextFrom(req), { entityType: "task", entityId: created.id, detail: input.repeat });
  return NextResponse.json({ task: created }, { status: 201 });
});
