import { z } from "zod";
import { isValidIso } from "@/server/reminders/dates";
import { TASK_REPEATS, type TaskRepeat } from "@/server/reminders/specs";

export const taskInput = z.object({
  title: z.string().trim().min(1, "Enter what to do").max(120),
  startDate: z.string().refine(isValidIso, "Not a real date"),
  repeat: z.enum(TASK_REPEATS).default("NONE"),
  reminderOffsets: z.array(z.number().int().min(0).max(60)).max(4).default([0]),
  notes: z.string().max(2000).default(""),
  /** Optional time of day (HH:MM, 24-hour). */
  time: z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Not a real time")]).default(""),
  acknowledgeWarnings: z.boolean().default(false),
});
export type TaskInput = z.infer<typeof taskInput>;

export interface TaskDTO {
  id: string;
  title: string;
  startDate: string;
  repeat: TaskRepeat;
  reminderOffsets: number[];
  notes: string;
  /** HH:MM or "" (all day). */
  time: string;
  /** Next open occurrence. */
  next: { id: string; dueDate: string; snoozedUntil: string } | null;
  doneCount: number;
  /** The most recently done or skipped occurrence, so it can be undone from the To-dos list. */
  lastResolved: { id: string; dueDate: string; status: "DONE" | "SKIPPED" } | null;
  createdAt: string;
  updatedAt: string;
}
