import { DEFAULT_PAY_OFFSETS } from "@/lib/payment-meta";
import { MEMO_OFFSETS, RETURN_OFFSETS, SERVICE_OFFSETS, WARRANTY_OFFSETS } from "@/lib/warranty";
import { addDays, diffDays } from "@/server/reminders/dates";
import type { StoredRow } from "@/server/store/types";

/** Default reminder lead times for documents (also in vault/model.ts; kept here to stay client-safe). */
const DEFAULT_EXPIRY_OFFSETS = [90, 30, 7, 0];
/** If the cron missed days, look back at most this far. */
export const MAX_CATCH_UP_DAYS = 7;

const nums = (v: string) =>
  (v ? v.split(",") : [])
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0);

/** Reminder lead times (days before the due date) for one due item, from its source. */
export interface OffsetSources {
  obligations: Map<string, StoredRow>;
  vault: Map<string, StoredRow>;
  tasks?: Map<string, StoredRow>;
}

export function offsetsFor(item: StoredRow, sources: OffsetSources): number[] {
  switch (item.source_type) {
    case "OBLIGATION": {
      if (item.kind === "STATEMENT") return [0];
      const o = sources.obligations.get(item.source_id);
      return o?.reminder_offsets ? nums(o.reminder_offsets) : DEFAULT_PAY_OFFSETS;
    }
    case "VAULT_EXPIRY": {
      const r = sources.vault.get(item.source_id);
      return r?.reminder_offsets ? nums(r.reminder_offsets) : DEFAULT_EXPIRY_OFFSETS;
    }
    case "WARRANTY":
      return WARRANTY_OFFSETS;
    case "RETURN_WINDOW":
      return RETURN_OFFSETS;
    case "SERVICE":
      return SERVICE_OFFSETS;
    case "MEMO":
      return MEMO_OFFSETS;
    case "TASK": {
      const k = sources.tasks?.get(item.source_id);
      return k?.reminder_offsets ? nums(k.reminder_offsets) : [0];
    }
    default:
      return [0];
  }
}

export type Reason = "upcoming" | "due" | "overdue" | "snooze-ended";

/**
 * Why (if at all) an open item belongs in the digest of day `d`:
 *  - due − offset = d (a lead-time reminder), or due on d;
 *  - overdue on its first day and then every 7 days;
 *  - its snooze ends on d.
 * Items still snoozed past d stay quiet.
 */
export function reasonOn(item: StoredRow, offsets: number[], d: string): Reason | null {
  if (item.status !== "OPEN" || item.deleted_at || !item.due_date) return null;
  if (item.snoozed_until && item.snoozed_until > d) return null;
  if (item.snoozed_until === d) return "snooze-ended";
  const left = diffDays(d, item.due_date);
  if (left === 0) return "due";
  if (left > 0) return offsets.includes(left) ? "upcoming" : null;
  const late = -left;
  return late === 1 || late % 7 === 0 ? "overdue" : null;
}

/** The days a digest on `today` covers: today, plus missed days since the last digest (up to a week). */
export function daysToCover(today: string, lastDigestDay: string | null): string[] {
  if (!lastDigestDay || lastDigestDay >= today) return [today];
  const from = addDays(lastDigestDay, 1) < addDays(today, -MAX_CATCH_UP_DAYS) ? addDays(today, -MAX_CATCH_UP_DAYS) : addDays(lastDigestDay, 1);
  const out: string[] = [];
  for (let d = from; d <= today; d = addDays(d, 1)) out.push(d);
  return out;
}

export interface DigestItem {
  id: string;
  title: string;
  dueDate: string;
  daysLeft: number;
}

export function selectDigest(
  dueItems: StoredRow[],
  sources: OffsetSources,
  today: string,
  lastDigestDay: string | null,
): DigestItem[] {
  const days = daysToCover(today, lastDigestDay);
  const out: DigestItem[] = [];
  for (const item of dueItems) {
    const offsets = offsetsFor(item, sources);
    // A missed day only counts if the item is still open today and not snoozed past today.
    if (item.snoozed_until && item.snoozed_until > today) continue;
    if (days.some((d) => reasonOn(item, offsets, d) !== null)) {
      out.push({ id: item.id, title: item.title, dueDate: item.due_date, daysLeft: diffDays(today, item.due_date) });
    }
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
}

export interface DigestMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/**
 * "3 due today, 1 overdue, 2 coming up: Car insurance, Dialog bill, +4 more".
 * Minimal mode shows a count only. Never amounts or secret values.
 */
export function digestMessage(items: DigestItem[], today: string, minimal: boolean): DigestMessage {
  const n = items.length;
  const base = { title: "LifeVault", url: "/", tag: `lv-digest-${today}` };
  if (minimal) return { ...base, body: `${n} item${n === 1 ? "" : "s"} need${n === 1 ? "s" : ""} attention` };
  const overdue = items.filter((i) => i.daysLeft < 0).length;
  const dueToday = items.filter((i) => i.daysLeft === 0).length;
  const upcoming = n - overdue - dueToday;
  const parts = [dueToday && `${dueToday} due today`, overdue && `${overdue} overdue`, upcoming && `${upcoming} coming up`].filter(Boolean);
  const names = items.slice(0, 3).map((i) => i.title);
  const more = n > 3 ? `, +${n - 3} more` : "";
  return { ...base, body: `${parts.join(", ")}: ${names.join(", ")}${more}` };
}
