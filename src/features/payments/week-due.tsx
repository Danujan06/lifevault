"use client";

import Link from "next/link";
import { formatMoney, todayIso } from "@/lib/format";
import { addDays } from "@/server/reminders/dates";
import { useDueRange, type TimelineItem } from "./api";

/** Overdue bills older than this aren't counted (they'd be long forgotten, not "this week"). */
const LOOKBACK_DAYS = 365;
export const WEEK_DAYS = 7;

export interface WeekDue {
  /** Amount due per currency, largest first. */
  totals: { currency: string; amount: number }[];
  /** Of which overdue, per currency. */
  overdue: { currency: string; amount: number }[];
  /** Bills due this week whose amount isn't known yet (variable bills, card payments). */
  unknown: TimelineItem[];
  count: number;
}

/**
 * What has to be paid in the next seven days: every open payment or expected auto-debit due by
 * then (overdue ones included, snoozed ones too: snoozing doesn't make a bill go away), each
 * counted once, summed per currency. Card statements and to-dos aren't payments.
 */
export function summariseWeek(items: TimelineItem[], today: string): WeekDue {
  const until = addDays(today, WEEK_DAYS);
  const due = items.filter((i) => i.status === "OPEN" && (i.kind === "PAY" || i.kind === "CONFIRM_DEBIT") && i.dueDate <= until);
  const seen = new Set<string>();
  const totals = new Map<string, number>();
  const overdue = new Map<string, number>();
  const unknown: TimelineItem[] = [];
  for (const i of due) {
    if (seen.has(i.id)) continue;
    seen.add(i.id);
    const amount = Number(i.expectedAmount);
    if (!i.expectedAmount || !Number.isFinite(amount) || amount <= 0) {
      unknown.push(i);
      continue;
    }
    const cur = i.currency || "LKR";
    totals.set(cur, (totals.get(cur) ?? 0) + amount);
    if (i.dueDate < today) overdue.set(cur, (overdue.get(cur) ?? 0) + amount);
  }
  const list = (m: Map<string, number>) => [...m].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => b.amount - a.amount);
  return { totals: list(totals), overdue: list(overdue), unknown, count: seen.size };
}

const bills = (n: number) => `${n} bill${n === 1 ? "" : "s"}`;

/** Payments, above the cards: how much is due in the next seven days. */
export function WeekDueSummary() {
  const today = todayIso();
  const { data, isLoading, error } = useDueRange(addDays(today, -LOOKBACK_DAYS), addDays(today, WEEK_DAYS));
  if (isLoading || error || !data) return null;
  const w = summariseWeek(data, today);
  if (!w.count) return null;

  const money = w.totals.map((t) => formatMoney(t.amount, t.currency)).join(" + ");
  const headline = [money && `${money} due`, w.unknown.length && `${bills(w.unknown.length)} awaiting an amount`].filter(Boolean).join(" + ");

  return (
    <section className="bg-card rounded-xl border p-4" data-testid="week-due" aria-label="Due in the next 7 days">
      <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Due in the next 7 days</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{headline}</p>
      {w.overdue.length > 0 && (
        <p className="text-destructive mt-1 text-sm">Includes {w.overdue.map((t) => formatMoney(t.amount, t.currency)).join(" + ")} overdue</p>
      )}
      {w.unknown.length > 0 && (
        <p className="text-muted-foreground mt-1 text-sm">
          Amount not known yet:{" "}
          {w.unknown.map((u, i) => (
            <span key={u.id}>
              {i > 0 && ", "}
              <Link href={`/due/${u.id}`} className="text-foreground underline underline-offset-4">
                {u.title}
              </Link>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}
