import { addMonthsIso, diffDays } from "@/server/reminders/dates";

/**
 * Warranty maths on plain "YYYY-MM-DD" dates, shared by the server (DTOs, reminders) and the
 * browser. "Today" is always the Sri Lanka calendar date (todayIso()), passed in.
 */

export type WarrantyStatus = "ACTIVE" | "EXPIRING" | "EXPIRED" | "CLAIMED" | "NONE";

/** A warranty within this many days of its end counts as "expiring soon". */
export const EXPIRING_SOON_DAYS = 30;

/** Reminder lead times (days before the date) used by the daily digest (Phase 5). */
export const WARRANTY_OFFSETS = [30, 7];
export const RETURN_OFFSETS = [3, 1, 0];
export const SERVICE_OFFSETS = [7, 0];
export const MEMO_OFFSETS = [0];

/**
 * Last day of cover: purchase date + N months on the same day of the month, clamped to the
 * month's end (31 Jan + 1 month -> 28/29 Feb; 29 Feb 2028 + 12 months -> 28 Feb 2029).
 * Empty when there is no warranty.
 */
export function warrantyExpiry(purchaseDate: string, months: number): string {
  if (!purchaseDate || !Number.isInteger(months) || months <= 0) return "";
  return addMonthsIso(purchaseDate, months);
}

export function warrantyStatus(expiry: string, claimedAt: string, today: string): WarrantyStatus {
  if (claimedAt) return "CLAIMED";
  if (!expiry) return "NONE";
  const left = diffDays(today, expiry);
  if (left < 0) return "EXPIRED";
  return left <= EXPIRING_SOON_DAYS ? "EXPIRING" : "ACTIVE";
}

/** Share of the warranty period still left, 0-100 (whole numbers). Null without a warranty. */
export function warrantyRemainingPct(purchaseDate: string, expiry: string, today: string): number | null {
  if (!purchaseDate || !expiry) return null;
  const total = diffDays(purchaseDate, expiry);
  if (total <= 0) return today <= expiry ? 100 : 0;
  const left = diffDays(today, expiry);
  return Math.max(0, Math.min(100, Math.round((left / total) * 100)));
}

export const WARRANTY_STATUS_META: Record<WarrantyStatus, { label: string }> = {
  ACTIVE: { label: "Active" },
  EXPIRING: { label: "Expiring soon" },
  EXPIRED: { label: "Expired" },
  CLAIMED: { label: "Claimed" },
  NONE: { label: "No warranty" },
};
