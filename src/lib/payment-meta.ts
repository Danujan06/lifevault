import {
  Banknote,
  CalendarSync,
  CreditCard,
  Landmark,
  ReceiptText,
  RefreshCcw,
  ShieldCheck,
  Zap,
  type AppIcon,
} from "@/components/icons";

/** Shared by the browser and the server. */
export const OBLIGATION_TYPES = ["INSURANCE", "LOAN", "CREDIT_CARD", "UTILITY", "SUBSCRIPTION", "TAX", "RENEWAL", "CUSTOM"] as const;
export type ObligationType = (typeof OBLIGATION_TYPES)[number];

export const OBLIGATION_META: Record<ObligationType, { label: string; icon: AppIcon; hint: string }> = {
  INSURANCE: { label: "Insurance premium", icon: ShieldCheck, hint: "Life, health, vehicle, home" },
  LOAN: { label: "Loan / lease / installments", icon: Landmark, hint: "Fixed number of payments" },
  CREDIT_CARD: { label: "Credit card", icon: CreditCard, hint: "Statement and payment dates" },
  UTILITY: { label: "Utility bill", icon: Zap, hint: "Electricity, water, phone, internet" },
  SUBSCRIPTION: { label: "Subscription", icon: RefreshCcw, hint: "Streaming, software, memberships" },
  TAX: { label: "Tax", icon: ReceiptText, hint: "Income tax, rates" },
  RENEWAL: { label: "Annual renewal", icon: CalendarSync, hint: "Revenue licence, registrations" },
  CUSTOM: { label: "Other", icon: Banknote, hint: "Anything else that repeats" },
};

export const CURRENCIES = ["LKR", "USD", "EUR", "GBP", "AUD", "INR", "AED", "SGD"] as const;

export const DEFAULT_PAY_OFFSETS = [7, 3, 1, 0];

export type RecurrenceDTO = { type: "ONCE" } | { type: "MONTHLY" } | { type: "EVERY_N_MONTHS"; n: number } | { type: "YEARLY" };
export type DueRuleDTO = { type: "FIXED_DAY"; day: number } | { type: "AFTER_STATEMENT"; days: number };

export function describeSchedule(o: {
  type: ObligationType;
  recurrence: RecurrenceDTO;
  startDate: string;
  statementDay: number | null;
  dueRule: DueRuleDTO | null;
}): string {
  if (o.type === "CREDIT_CARD" && o.statementDay && o.dueRule) {
    const due = o.dueRule.type === "FIXED_DAY" ? `due on the ${ordinal(o.dueRule.day)}` : `due ${o.dueRule.days} days later`;
    return `Statement on the ${ordinal(o.statementDay)}, ${due}`;
  }
  const day = Number(o.startDate.slice(8, 10));
  switch (o.recurrence.type) {
    case "ONCE":
      return "One-off";
    case "MONTHLY":
      return `Monthly on the ${ordinal(day)}`;
    case "EVERY_N_MONTHS":
      return `Every ${o.recurrence.n} months on the ${ordinal(day)}`;
    case "YEARLY":
      return `Yearly on ${o.startDate.slice(8, 10)}/${o.startDate.slice(5, 7)}`;
  }
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** Urgency bands for the dashboard. Auto-debit items sit one band lower (they just need a check). */
export type Urgency = "overdue" | "soon3" | "soon7" | "later";

export function urgencyOf(daysLeft: number, lowUrgency: boolean): Urgency {
  if (daysLeft < 0) return "overdue";
  const band: Urgency = daysLeft <= 3 ? "soon3" : daysLeft <= 7 ? "soon7" : "later";
  if (!lowUrgency) return band;
  return band === "soon3" ? "soon7" : "later";
}
