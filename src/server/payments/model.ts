import { z } from "zod";
import { DEFAULT_PAY_OFFSETS, OBLIGATION_TYPES, type DueRuleDTO, type ObligationType, type RecurrenceDTO } from "@/lib/payment-meta";
import { isValidIso } from "@/server/reminders/dates";
import type { DueKind, SourceType } from "@/server/reminders/specs";

const isoDate = z.string().refine(isValidIso, "Not a real date");
const optionalDate = z.union([isoDate, z.literal("")]).default("");
const money = z.union([z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Use a number like 4500 or 4500.50"), z.literal("")]).default("");

export const recurrenceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ONCE") }),
  z.object({ type: z.literal("MONTHLY") }),
  z.object({ type: z.literal("EVERY_N_MONTHS"), n: z.number().int().min(2).max(60) }),
  z.object({ type: z.literal("YEARLY") }),
]);

export const dueRuleSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("FIXED_DAY"), day: z.number().int().min(1).max(31) }),
  z.object({ type: z.literal("AFTER_STATEMENT"), days: z.number().int().min(0).max(60) }),
]);

export const obligationInput = z
  .object({
    type: z.enum(OBLIGATION_TYPES),
    title: z.string().trim().min(1, "Enter a name").max(120),
    provider: z.string().trim().max(120).default(""),
    amount: money,
    amountVaries: z.boolean().default(false),
    currency: z.string().regex(/^[A-Z]{3}$/).default("LKR"),
    recurrence: recurrenceSchema.default({ type: "MONTHLY" }),
    startDate: isoDate,
    endDate: optionalDate,
    totalInstallments: z.number().int().min(0).max(600).default(0),
    installmentsPaidBefore: z.number().int().min(0).max(600).default(0),
    reminderOffsets: z.array(z.number().int().min(0).max(60)).max(6).default(DEFAULT_PAY_OFFSETS),
    autoDebit: z.boolean().default(false),
    vaultRecordId: z.union([z.string().uuid(), z.literal("")]).default(""),
    cardLast4: z.union([z.string().regex(/^\d{4}$/, "Only the last 4 digits"), z.literal("")]).default(""),
    statementDay: z.number().int().min(1).max(31).nullable().default(null),
    dueRule: dueRuleSchema.nullable().default(null),
    status: z.enum(["ACTIVE", "PAUSED", "ENDED"]).default("ACTIVE"),
    notes: z.string().max(5000).default(""),
    tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
    /** Paid on someone else's behalf: the reminders are yours, the money isn't your spending. */
    forOther: z.boolean().default(false),
    forWhom: z.string().trim().max(60).default(""),
    acknowledgeWarnings: z.boolean().default(false),
  })
  .superRefine((o, ctx) => {
    if (o.endDate && o.endDate < o.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date is before the first due date" });
    if (o.type === "CREDIT_CARD") {
      if (!o.statementDay) ctx.addIssue({ code: "custom", path: ["statementDay"], message: "Enter the statement day" });
      if (!o.dueRule) ctx.addIssue({ code: "custom", path: ["dueRule"], message: "Choose when the payment is due" });
    } else if (!o.amountVaries && !o.amount) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter the amount, or tick 'Amount changes each time'" });
    }
    if (o.totalInstallments && o.installmentsPaidBefore >= o.totalInstallments) {
      ctx.addIssue({ code: "custom", path: ["installmentsPaidBefore"], message: "Already-paid must be less than the total" });
    }
  });
export type ObligationInput = z.infer<typeof obligationInput>;

export interface DueItemDTO {
  id: string;
  sourceType: SourceType;
  sourceId: string;
  kind: DueKind;
  title: string;
  dueDate: string;
  seqNo: number | null;
  expectedAmount: string;
  currency: string;
  lowUrgency: boolean;
  status: "OPEN" | "DONE" | "SKIPPED" | "CANCELLED";
  snoozedUntil: string;
  resolvedAt: string;
}

export interface PaymentDTO {
  id: string;
  dueItemId: string;
  obligationId: string;
  paidOn: string;
  amount: string;
  currency: string;
  note: string;
  proofCount: number;
}

export interface ObligationDTO {
  id: string;
  type: ObligationType;
  title: string;
  provider: string;
  amount: string;
  amountVaries: boolean;
  currency: string;
  recurrence: RecurrenceDTO;
  startDate: string;
  endDate: string;
  totalInstallments: number;
  installmentsPaidBefore: number;
  reminderOffsets: number[];
  autoDebit: boolean;
  vaultRecordId: string;
  cardLast4: string;
  statementDay: number | null;
  dueRule: DueRuleDTO | null;
  status: "ACTIVE" | "PAUSED" | "ENDED";
  notes: string;
  tags: string[];
  forOther: boolean;
  forWhom: string;
  createdAt: string;
  updatedAt: string;
  /** Next open payment (not statements). */
  next: DueItemDTO | null;
  paidCount: number;
  paidTotal: number;
}
