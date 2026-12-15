import { randomUUID } from "node:crypto";
import { findCardNumbers } from "@/lib/card-guard";
import { todayIso } from "@/lib/format";
import { diffDays } from "@/server/reminders/dates";
import { materialise } from "@/server/reminders/materialise";
import { TASK_REPEATS, type TaskRepeat } from "@/server/reminders/specs";
import { NotFoundError, type Store, type StoredRow } from "@/server/store/types";
import { NeedsConfirmationError } from "@/server/vault/errors";
import type { TaskDTO, TaskInput } from "./model";

const T = "tasks";
const D = "due_items";

/** A one-off to-do that was done (or skipped) this many days ago leaves the list and is deleted. */
export const FINISHED_KEEP_DAYS = 3;
/** Most to-dos one daily run deletes, so a backlog can't eat the Sheets quota or the job's time. */
export const PURGE_PER_RUN = 20;

/** The Sri Lanka date an ISO timestamp falls on ("" if it isn't one), to compare with `today`. */
function localDate(iso: string | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? "" : todayIso(new Date(t));
}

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

  /**
   * One-off to-dos that were finished at least FINISHED_KEEP_DAYS ago: nothing open, and the
   * last occurrence done or skipped that long ago. Repeating to-dos never finish this way.
   */
  function finishedLongAgo(r: StoredRow, dues: StoredRow[]): StoredRow[] | null {
    if (((TASK_REPEATS as readonly string[]).includes(r.repeat) ? r.repeat : "NONE") !== "NONE") return null;
    const mine = dues.filter((d) => d.source_type === "TASK" && d.source_id === r.id);
    if (!mine.length || mine.some((d) => d.status === "OPEN")) return null;
    const resolved = mine.filter((d) => d.status === "DONE" || d.status === "SKIPPED");
    if (!resolved.length) return null;
    const last = resolved.map((d) => localDate(d.resolved_at)).sort().at(-1) ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(last) || diffDays(last, today) < FINISHED_KEEP_DAYS) return null;
    return mine;
  }

  async function requireTask(id: string) {
    const r = await store.get(T, id);
    if (!r || r.deleted_at) throw new NotFoundError(T, id);
    return r;
  }

  return {
    /** Soonest next date first; finished one-offs last, and gone once finished 3+ days ago. */
    async listTasks(): Promise<TaskDTO[]> {
      const t = await store.batchList([T, "due_items"]);
      return t[T]
        .filter((r) => !finishedLongAgo(r, t.due_items))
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

    /**
     * Deletes one-off to-dos finished at least FINISHED_KEEP_DAYS ago, with their done
     * occurrences, so they leave the calendar and history too. Run by the daily job.
     * At most `limit` per run; later runs finish a backlog. Returns how many to-dos were deleted.
     */
    async purgeFinished(limit = PURGE_PER_RUN): Promise<number> {
      const t = await store.batchList([T, D]);
      let purged = 0;
      for (const r of t[T]) {
        if (purged >= limit) break;
        const occurrences = finishedLongAgo(r, t[D]);
        if (!occurrences) continue;
        // The to-do goes first: if a write fails after this, materialise sees a deleted to-do and
        // leaves it alone. The other way round, it would see a live one-off with no occurrence
        // and make a new open one, bringing a finished to-do back as overdue.
        await store.softDelete(T, r.id);
        for (const d of occurrences) await store.softDelete(D, d.id);
        purged++;
      }
      return purged;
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
