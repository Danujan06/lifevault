import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

export const APP_TIMEZONE = "Asia/Colombo";

/** DD/MM/YYYY in Sri Lanka time. */
export function formatDate(d: Date | string, tz = APP_TIMEZONE): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return format(new TZDate(date, tz), "dd/MM/yyyy");
}

/** e.g. "Friday, 27 November" in Sri Lanka time. */
export function formatLongDay(d: Date, tz = APP_TIMEZONE): string {
  return format(new TZDate(d, tz), "EEEE, d MMMM");
}

export function greeting(d: Date, tz = APP_TIMEZONE): string {
  const h = new TZDate(d, tz).getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/** "2026-12-05" -> "05/12/2026". Calendar dates are stored as plain YYYY-MM-DD. */
export function formatIsoDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Today's calendar date in Sri Lanka as YYYY-MM-DD. */
export function todayIso(now = new Date(), tz = APP_TIMEZONE): string {
  return format(new TZDate(now, tz), "yyyy-MM-dd");
}

/** Whole days from today (Sri Lanka) until an ISO date; negative when it's in the past. */
export function daysUntil(iso: string, now = new Date(), tz = APP_TIMEZONE): number {
  const a = Date.parse(`${todayIso(now, tz)}T00:00:00Z`);
  const b = Date.parse(`${iso}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** LKR 48,500.00 style, any ISO currency. */
export function formatMoney(amount: number, currency = "LKR"): string {
  return new Intl.NumberFormat("en-LK", { style: "currency", currency, currencyDisplay: "code" }).format(amount);
}
