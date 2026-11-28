import "server-only";
import { todayIso } from "@/lib/format";
import { getStore } from "@/server/store";
import { createTasksService, type TasksService } from "./service";

export async function tasks(): Promise<TasksService> {
  return createTasksService({ store: await getStore(), today: todayIso() });
}
