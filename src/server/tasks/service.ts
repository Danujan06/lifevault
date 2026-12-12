import { randomUUID } from "node:crypto";
import { findCardNumbers } from "@/lib/card-guard";
import { materialise } from "@/server/reminders/materialise";
import { TASK_REPEATS, type TaskRepeat } from "@/server/reminders/specs";
import { NotFoundError, type Store, type StoredRow } from "@/server/store/types";
import { NeedsConfirmationError } from "@/server/vault/errors";
import type { TaskDTO, TaskInput } from "./model";

const T = "tasks";

const nums = (v: string) =>
  (v ? v.split(",") : [])
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0);

export function createTasksService({ store, today }: { store: Store; today: string }) {
  function toDTO(r: StoredRow, dues: StoredRow[]): TaskDTO {
    const mine = dues.filter((d) => d.source_type === "TASK" && d.source_id === r.id);
    const next = mine.filter((d) => d.status === "OPEN").sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
    const last = mine
      .filter((d) => d.status === "DONE" || d.status === "SKIPPED")
      .sort((a, b) => (b.resolved_at ?? "").localeCompare(a.resolved_at ?? "") || b.due_date.localeCompare(a.due_date))[0];
    return {
      id: r.id,
      title: r.title,
      startDate: r.start_date,
      repeat: ((TASK_REPEATS as readonly string[]).includes(r.repeat) ? r.repeat : "NONE") as TaskRepeat,
      reminderOffsets: r.reminder_offsets ? nums(r.reminder_offsets) : [0],
      notes: r.notes,
      time: /^\d\d:\d\d$/.test(r.time ?? "") ? r.time : "",
      next: next ? { id: next.id, dueDate: next.due_date, snoozedUntil: next.snoozed_until } : null,
      doneCount: mine.filter((d) => d.status === "DONE").length,
      lastResolved: last ? { id: last.id, dueDate: last.due_date, status: last.status as "DONE" | "SKIPPED" } : null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function row(i: TaskInput) {
    return {
      title: i.title,
      start_date: i.startDate,
      repeat: i.repeat,
      // Daily to-dos only remind on the day itself ("a week before" means nothing for them).
      reminder_offsets: i.repeat === "DAILY" ? "0" : [...new Set(i.reminderOffsets)].sort((a, b) => b - a).join(","),
      notes: i.notes,
      time: i.time,
    };
  }

  function guard(i: TaskInput) {
    const warnings = [i.title, i.notes].flatMap((t) => findCardNumbers(t).map((c) => `Looks like a full card number (${c}). Store only the last 4 digits.`));
    if (warnings.length && !i.acknowledgeWarnings) throw new NeedsConfirmationError(warnings);
  }

  async function one(id: string): Promise<TaskDTO> {
    const t = await store.batchList([T, "due_items"]);
    const r = t[T].find((x) => x.id === id);
    if (!r) throw new NotFoundError(T, id);
    return toDTO(r, t.due_items);
  }

  async function requireTask(id: string) {
    const r = await store.get(T, id);
    if (!r || r.deleted_at) throw new NotFoundError(T, id);
    return r;
  }

  return {
    /** Soonest next date first; finished one-offs last. */
    async listTasks(): Promise<TaskDTO[]> {
      const t = await store.batchList([T, "due_items"]);
      return t[T]
        .map((r) => toDTO(r, t.due_items))
        .sort((a, b) => (a.next?.dueDate ?? "9999").localeCompare(b.next?.dueDate ?? "9999") || a.title.localeCompare(b.title));
    },

    getTask: one,

    async createTask(input: TaskInput): Promise<TaskDTO> {
      guard(input);
      const id = randomUUID();
      await store.insert(T, [{ id, ...row(input) }]);
      await materialise(store, today, { sourceIds: [id] });
      return one(id);
    },

    async updateTask(id: string, input: TaskInput, expectedUpdatedAt?: string): Promise<TaskDTO> {
      await requireTask(id);
      guard(input);
      await store.update(T, id, row(input), expectedUpdatedAt);
      await materialise(store, today, { sourceIds: [id] });
      return one(id);
    },

    /** Open reminders are cancelled; done ones stay in the history. */
    async deleteTask(id: string): Promise<void> {
      await requireTask(id);
      await store.softDelete(T, id);
      await materialise(store, today, { sourceIds: [id] });
    },
  };
}

export type TasksService = ReturnType<typeof createTasksService>;
