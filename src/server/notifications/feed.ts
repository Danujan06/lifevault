import { addDays } from "@/server/reminders/dates";
import type { Store } from "@/server/store/types";
import { offsetsFor } from "./digest";
import { buildCalendar, type IcsEvent } from "./ics";

/**
 * The ICS feed: every open due item from 30 days back to 12 months ahead, one all-day event
 * each with a stable UID, an alarm per reminder offset, and a deep link as the description.
 * Amounts only when "minimal notifications" is off; never secret values.
 */
const taskTime = (t: string | undefined) => (t && /^\d\d:\d\d$/.test(t) ? t : undefined);

export async function calendarFeed(store: Store, opts: { today: string; origin: string; minimal: boolean; now?: Date }): Promise<string> {
  const t = await store.batchList(["due_items", "obligations", "vault_records", "tasks"]);
  const sources = {
    obligations: new Map(t.obligations.map((o) => [o.id, o])),
    vault: new Map(t.vault_records.map((r) => [r.id, r])),
    tasks: new Map(t.tasks.map((k) => [k.id, k])),
  };
  const from = addDays(opts.today, -30);
  const to = addDays(opts.today, 365);
  const fmt = (amount: string, currency: string) =>
    new Intl.NumberFormat("en-LK", { style: "currency", currency: currency || "LKR", currencyDisplay: "code" }).format(Number(amount));

  const events: IcsEvent[] = t.due_items
    .filter((d) => d.status === "OPEN" && d.due_date >= from && d.due_date <= to)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .map((d) => {
      const link = `${opts.origin}/due/${d.id}`;
      const amount = !opts.minimal && d.expected_amount && Number(d.expected_amount) ? ` (${fmt(d.expected_amount, d.currency)})` : "";
      return {
        uid: `${d.id}@lifevault`,
        date: d.due_date,
        summary: `${d.title}${amount}`,
        description: link,
        url: link,
        alarms: offsetsFor(d, sources),
        time: d.source_type === "TASK" ? taskTime(sources.tasks.get(d.source_id)?.time) : undefined,
      };
    });
  return buildCalendar(events, opts.now);
}
