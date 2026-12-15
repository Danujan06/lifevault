import { describe, expect, it } from "vitest";
import { calendarFeed } from "@/server/notifications/feed";
import { alarmTrigger, buildCalendar, escapeText, foldLine, hashToken, icsTokenAllowed, newIcsToken, tokenMatches } from "@/server/notifications/ics";
import { createPaymentsService } from "@/server/payments/service";
import { obligationInput } from "@/server/payments/model";
import { MemoryStore } from "@/server/store/memory-store";

describe("ICS tokens", () => {
  it("are 32 random bytes; only the hash is compared", () => {
    const t = newIcsToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newIcsToken()).not.toBe(t);
    expect(tokenMatches(t, hashToken(t))).toBe(true);
    expect(tokenMatches(newIcsToken(), hashToken(t))).toBe(false);
    expect(tokenMatches(t, null)).toBe(false);
    expect(tokenMatches(t, "")).toBe(false);
    expect(tokenMatches("short", hashToken("short"))).toBe(false);
  });
});

describe("ICS text", () => {
  it("escapes RFC 5545 special characters", () => {
    expect(escapeText("Bill, card; a\\b\nnext")).toBe("Bill\\, card\\; a\\\\b\\nnext");
  });

  it("folds long lines at 75 octets without splitting characters", () => {
    const long = `SUMMARY:${"é".repeat(60)}`;
    const folded = foldLine(long);
    for (const l of folded.split("\r\n")) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(long);
    expect(foldLine("SHORT")).toBe("SHORT");
  });

  it("alarms ring at 09:00 on the reminder day", () => {
    expect(alarmTrigger(0)).toBe("PT9H");
    expect(alarmTrigger(1)).toBe("-PT15H");
    expect(alarmTrigger(7)).toBe("-PT159H");
  });

  it("builds all-day events with stable UIDs and one alarm per offset", () => {
    const ics = buildCalendar([{ uid: "abc@lifevault", date: "2026-12-31", summary: "Insurance", description: "https://x/due/abc", url: "https://x/due/abc", alarms: [7, 0] }], new Date("2026-11-28T00:00:00Z"));
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("UID:abc@lifevault\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261231\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20270101\r\n"); // crosses the year
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics).toContain("DTSTAMP:20261128T000000Z");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("a to-do with a time is a timed event (in UTC) whose alarms ring at that time", () => {
    const ics = buildCalendar(
      [{ uid: "t@lifevault", date: "2026-12-01", time: "19:00", summary: "Call mum", description: "x", url: "https://x", alarms: [1, 0] }],
      new Date("2026-11-28T00:00:00Z"),
    );
    expect(ics).toContain("DTSTART:20261201T133000Z\r\n"); // 19:00 in Colombo (+05:30)
    expect(ics).toContain("DTEND:20261201T140000Z\r\n");
    expect(ics).toContain("TRIGGER:PT0M\r\n");
    expect(ics).toContain("TRIGGER:-P1D\r\n");
    expect(ics).not.toContain("VALUE=DATE");
  });
});

describe("calendar feed", () => {
  it("lists open items with deep links; amounts only when not minimal", async () => {
    const store = new MemoryStore();
    await store.ensureSchema();
    await createPaymentsService({ store, today: "2026-11-28" }).createObligation(
      obligationInput.parse({ type: "INSURANCE", title: "Car insurance", amount: "48500", startDate: "2026-12-10", recurrence: { type: "YEARLY" } }),
    );
    const full = await calendarFeed(store, { today: "2026-11-28", origin: "https://lv.example", minimal: false });
    expect(full).toMatch(/SUMMARY:Car insurance \(LKR\s48\\,500\.00\)/); // Intl puts a no-break space after the code
    expect(full).toMatch(/DESCRIPTION:https:\/\/lv\.example\/due\/[0-9a-f-]{36}/);
    expect(full.match(/BEGIN:VEVENT/g)).toHaveLength(1); // the next yearly one is beyond 12 months
    expect(full.match(/BEGIN:VALARM/g)).toHaveLength(4); // default 7,3,1,0
    const minimal = await calendarFeed(store, { today: "2026-11-28", origin: "https://lv.example", minimal: true });
    expect(minimal).toContain("SUMMARY:Car insurance\r\n");
    // Check for the amount itself: the feed also has random UUIDs, which can contain "48" by chance.
    expect(minimal).not.toMatch(/48\\?,?500/);
    expect(minimal).not.toContain("LKR");
  });
});

describe("icsTokenAllowed", () => {
  const token = newIcsToken();
  const reads = (cached: string | null, fresh: string | null) => {
    const log: boolean[] = [];
    return { log, read: async (f: boolean) => (log.push(f), f ? fresh : cached) };
  };

  it("refuses a malformed token without reading anything", async () => {
    const r = reads(hashToken(token), hashToken(token));
    expect(await icsTokenAllowed("nope", r.read, () => true)).toBe(false);
    expect(r.log).toEqual([]);
  });
  it("confirms a cached match with a fresh read, so a link turned off elsewhere stops at once", async () => {
    const ok = reads(hashToken(token), hashToken(token));
    expect(await icsTokenAllowed(token, ok.read, () => false)).toBe(true);
    expect(ok.log).toEqual([false, true]);
    expect(await icsTokenAllowed(token, reads(hashToken(token), "").read, () => true)).toBe(false);
  });
  it("lets a link just made elsewhere through with a fresh read, within the budget", async () => {
    const r = reads(hashToken("old"), hashToken(token));
    expect(await icsTokenAllowed(token, r.read, () => true)).toBe(true);
    expect(r.log).toEqual([false, true]);
  });
  it("refuses an unmatched token from the cache once the budget is used up", async () => {
    const r = reads(hashToken("old"), hashToken(token));
    expect(await icsTokenAllowed(token, r.read, () => false)).toBe(false);
    expect(r.log).toEqual([false]);
  });
});

