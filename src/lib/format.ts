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

/** LKR 48,500.00 style, any ISO currency. */
export function formatMoney(amount: number, currency = "LKR"): string {
  return new Intl.NumberFormat("en-LK", { style: "currency", currency, currencyDisplay: "code" }).format(amount);
}
