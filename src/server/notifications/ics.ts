import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { TZDate } from "@date-fns/tz";

/** 32 random bytes, URL-safe. The URL is the credential, so only its hash is stored. */
export function newIcsToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The shape of a link token (checked before anything is read). */
export function looksLikeIcsToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/**
 * Whether a calendar link token may read the feed. The order keeps random requests off Google
 * Sheets: malformed tokens are refused outright; a token matching the cached hash is confirmed
 * with a fresh read (a link turned off elsewhere stops at once); a token that doesn't match the
 * cache gets a fresh read only while `allowFresh()` says so (a link just made elsewhere).
 */
export async function icsTokenAllowed(
  token: string,
  readHash: (fresh: boolean) => Promise<string | null>,
  allowFresh: () => boolean,
): Promise<boolean> {
  if (!looksLikeIcsToken(token)) return false;
  if (!tokenMatches(token, await readHash(false)) && !allowFresh()) return false;
  return tokenMatches(token, await readHash(true));
}

export function tokenMatches(token: string, storedHash: string | null): boolean {
  if (!storedHash || !looksLikeIcsToken(token)) return false;
  const a = Buffer.from(hashToken(token), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface IcsEvent {
  uid: string;
  date: string; // YYYY-MM-DD
  /** HH:MM local time: a 30-minute event whose alarms ring at that time. Without it: all day. */
  time?: string;
  summary: string;
  description: string;
  url: string;
  /** Days before the date; alarms ring at 09:00 local time on that day. */
  alarms: number[];
}

/** RFC 5545 text escaping. */
export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Folds lines longer than 75 octets (continuation lines start with a space), never splitting a UTF-8 character. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    const limit = out.length ? 74 : 75; // continuation lines carry the leading space
    if (bytes + n > limit) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const compact = (iso: string) => iso.replace(/-/g, "");

function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Trigger for "n days before, at 09:00", relative to the all-day event's start (00:00). */
export function alarmTrigger(daysBefore: number): string {
  return daysBefore <= 0 ? "PT9H" : `-PT${daysBefore * 24 - 9}H`;
}

/** Trigger for a timed event: at the time itself, or n days before at the same time. */
export function timedTrigger(daysBefore: number): string {
  return daysBefore <= 0 ? "PT0M" : `-P${daysBefore}D`;
}

/** A local date + HH:MM in `tz`, plus `addMinutes`, as a UTC iCalendar stamp (YYYYMMDDTHHMMSSZ). */
function utcStamp(iso: string, hhmm: string, tz: string, addMinutes: number): string {
  const [y, mo, d] = iso.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const local = new TZDate(y, mo - 1, d, h, mi + addMinutes, 0, tz);
  return new Date(local.getTime()).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function buildCalendar(events: IcsEvent[], now = new Date(), tz = "Asia/Colombo"): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LifeVault//Reminders//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:LifeVault",
    `X-WR-TIMEZONE:${tz}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      ...(e.time
        ? [`DTSTART:${utcStamp(e.date, e.time, tz, 0)}`, `DTEND:${utcStamp(e.date, e.time, tz, 30)}`]
        : [`DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`]),
      `SUMMARY:${escapeText(e.summary)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
      `URL:${e.url}`,
      "TRANSP:TRANSPARENT",
    );
    for (const d of [...new Set(e.alarms)].sort((a, b) => b - a)) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapeText(e.summary)}`, `TRIGGER:${e.time ? timedTrigger(d) : alarmTrigger(d)}`, "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
