import { z } from "zod";
import { isValidIso } from "@/server/reminders/dates";
import { TASK_REPEATS, type TaskRepeat } from "@/server/reminders/specs";

export const taskInput = z.object({
  title: z.string().trim().min(1, "Enter what to do").max(120),
  startDate: z.string().refine(isValidIso, "Not a real date"),
  repeat: z.enum(TASK_REPEATS).default("NONE"),
  reminderOffsets: z.array(z.number().int().min(0).max(60)).max(4).default([0]),
  notes: z.string().max(2000).default(""),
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
  /** Next open occurrence. */
  next: { id: string; dueDate: string; snoozedUntil: string } | null;
  doneCount: number;
  createdAt: string;
  updatedAt: string;
}
