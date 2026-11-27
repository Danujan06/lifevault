import { z } from "zod";
import { isValidIso } from "@/server/reminders/dates";

export const memoInput = z.object({
  title: z.string().trim().min(1, "Enter a title").max(120),
  body: z.string().max(10000).default(""),
  /** undefined = leave unchanged, "" = clear */
  secureBody: z.string().max(5000).optional(),
  remindOn: z.union([z.string().refine(isValidIso, "Not a real date"), z.literal("")]).default(""),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  pinned: z.boolean().default(false),
  acknowledgeWarnings: z.boolean().default(false),
});
export type MemoInput = z.infer<typeof memoInput>;

export interface MemoDTO {
  id: string;
  title: string;
  body: string;
  hasSecureBody: boolean;
  remindOn: string;
  tags: string[];
  pinned: boolean;
  attachmentCount: number;
  /** The open reminder for remindOn, if any (null once it's done). */
  reminder: { id: string; status: "OPEN" | "DONE" | "SKIPPED"; snoozedUntil: string } | null;
  createdAt: string;
  updatedAt: string;
}
