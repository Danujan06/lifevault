import { describe, expect, it } from "vitest";
import { todayIso } from "@/lib/format";
import { warrantyExpiry, warrantyRemainingPct, warrantyStatus } from "@/lib/warranty";

describe("warranty expiry", () => {
  it("adds whole months on the same day", () => {
    expect(warrantyExpiry("2026-03-15", 12)).toBe("2027-03-15");
    expect(warrantyExpiry("2026-03-15", 6)).toBe("2026-09-15");
    expect(warrantyExpiry("2026-11-28", 24)).toBe("2028-11-28");
  });

  it("is month-end safe", () => {
    expect(warrantyExpiry("2026-01-31", 1)).toBe("2026-02-28");
    expect(warrantyExpiry("2027-01-31", 13)).toBe("2028-02-29"); // into a leap year
    expect(warrantyExpiry("2026-08-31", 1)).toBe("2026-09-30");
    expect(warrantyExpiry("2026-10-31", 3)).toBe("2027-01-31"); // crossing the year, no drift
  });

  it("handles leap days", () => {
    expect(warrantyExpiry("2028-02-29", 12)).toBe("2029-02-28");
    expect(warrantyExpiry("2028-02-29", 48)).toBe("2032-02-29");
    expect(warrantyExpiry("2099-02-28", 12)).toBe("2100-02-28"); // 2100 is not a leap year
    expect(warrantyExpiry("2096-02-29", 48)).toBe("2100-02-28");
  });

  it("is empty without a warranty or a date", () => {
    expect(warrantyExpiry("2026-03-15", 0)).toBe("");
    expect(warrantyExpiry("", 12)).toBe("");
    expect(warrantyExpiry("2026-03-15", 1.5)).toBe("");
  });
});

describe("warranty status", () => {
  const today = "2026-11-28";
  it("is active, expiring soon (<= 30 days), expired", () => {
    expect(warrantyStatus("2027-06-01", "", today)).toBe("ACTIVE");
    expect(warrantyStatus("2026-12-29", "", today)).toBe("ACTIVE"); // 31 days
    expect(warrantyStatus("2026-12-28", "", today)).toBe("EXPIRING"); // 30 days
    expect(warrantyStatus("2026-11-28", "", today)).toBe("EXPIRING"); // last day of cover
    expect(warrantyStatus("2026-11-27", "", today)).toBe("EXPIRED");
  });

  it("a claim overrides the expiry", () => {
    expect(warrantyStatus("2027-06-01", "2026-11-01", today)).toBe("CLAIMED");
    expect(warrantyStatus("2025-01-01", "2024-12-01", today)).toBe("CLAIMED");
  });

  it("no warranty", () => {
    expect(warrantyStatus("", "", today)).toBe("NONE");
  });

  it("uses the Sri Lanka calendar day, not UTC", () => {
    // 19:00 UTC on 27 Nov is 00:30 on 28 Nov in Colombo (UTC+5:30).
    const lateUtc = new Date("2026-11-27T19:00:00Z");
    expect(todayIso(lateUtc)).toBe("2026-11-28");
    expect(warrantyStatus("2026-11-27", "", todayIso(lateUtc))).toBe("EXPIRED");
    // 18:29 UTC is still 23:59 on 27 Nov there: the last day of cover.
    const beforeMidnight = new Date("2026-11-27T18:29:00Z");
    expect(warrantyStatus("2026-11-27", "", todayIso(beforeMidnight))).toBe("EXPIRING");
  });
});

describe("warranty time remaining", () => {
  it("is 100 on the purchase day, 0 at the end, proportional in between", () => {
    expect(warrantyRemainingPct("2026-01-01", "2027-01-01", "2026-01-01")).toBe(100);
    expect(warrantyRemainingPct("2026-01-01", "2027-01-01", "2027-01-01")).toBe(0);
    expect(warrantyRemainingPct("2026-01-01", "2027-01-01", "2026-07-02")).toBe(50);
    expect(warrantyRemainingPct("2026-01-01", "2027-01-01", "2030-01-01")).toBe(0);
  });
  it("is null without a warranty", () => {
    expect(warrantyRemainingPct("2026-01-01", "", "2026-02-01")).toBeNull();
  });
});
