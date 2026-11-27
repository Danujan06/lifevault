import { describe, expect, it } from "vitest";
import { addDays, addMonthsIso, clampDay, daysInMonth, diffDays, isLeapYear, isValidIso } from "@/server/reminders/dates";
import { cardCycles, occurrences, parseDueRule, parseRecurrence } from "@/server/reminders/recurrence";

const dates = (xs: { date: string }[]) => xs.map((x) => x.date);

describe("calendar dates", () => {
  it("knows leap years, including centuries", () => {
    expect([2024, 2028, 2000].map(isLeapYear)).toEqual([true, true, true]);
    expect([2026, 2100, 1900].map(isLeapYear)).toEqual([false, false, false]);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
  });

  it("clamps days to the end of the month", () => {
    expect(clampDay(2026, 2, 31)).toBe("2026-02-28");
    expect(clampDay(2028, 2, 31)).toBe("2028-02-29");
    expect(clampDay(2026, 4, 31)).toBe("2026-04-30");
  });

  it("adds days and months across month and year ends", () => {
    expect(addDays("2026-12-25", 10)).toBe("2027-01-04");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addMonthsIso("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsIso("2026-11-15", 13)).toBe("2027-12-15");
    expect(diffDays("2026-11-28", "2026-12-05")).toBe(7);
    expect(diffDays("2026-12-05", "2026-11-28")).toBe(-7);
  });

  it("validates dates", () => {
    expect(isValidIso("2026-02-29")).toBe(false);
    expect(isValidIso("2028-02-29")).toBe(true);
    expect(isValidIso("2026-13-01")).toBe(false);
  });
});

describe("occurrences", () => {
  it("monthly on the 31st clamps each month without drifting", () => {
    const r = occurrences({ type: "MONTHLY" }, "2026-01-31", "2026-06-30");
    expect(dates(r)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31", "2026-06-30"]);
    expect(r.map((x) => x.cycleKey)).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]);
  });

  it("monthly on the 30th in a leap year February", () => {
    expect(dates(occurrences({ type: "MONTHLY" }, "2028-01-30", "2028-03-31"))).toEqual(["2028-01-30", "2028-02-29", "2028-03-30"]);
  });

  it("every 3 months from 31 January", () => {
    expect(dates(occurrences({ type: "EVERY_N_MONTHS", n: 3 }, "2026-01-31", "2027-01-31"))).toEqual([
      "2026-01-31",
      "2026-04-30",
      "2026-07-31",
      "2026-10-31",
      "2027-01-31",
    ]);
  });

  it("yearly on 29 February uses 28 February in other years", () => {
    const r = occurrences({ type: "YEARLY" }, "2028-02-29", "2032-12-31");
    expect(dates(r)).toEqual(["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
    expect(r.map((x) => x.cycleKey)).toEqual(["2028", "2029", "2030", "2031", "2032"]);
  });

  it("once", () => {
    expect(occurrences({ type: "ONCE" }, "2026-12-01", "2027-12-01")).toEqual([{ date: "2026-12-01", cycleKey: "once", index: 0 }]);
    expect(occurrences({ type: "ONCE" }, "2028-12-01", "2027-12-01")).toEqual([]);
  });

  it("stops at the end date and at the installment count", () => {
    expect(dates(occurrences({ type: "MONTHLY" }, "2026-01-10", "2030-01-01", { endDate: "2026-03-09" }))).toEqual(["2026-01-10", "2026-02-10"]);
    expect(occurrences({ type: "MONTHLY" }, "2026-01-10", "2030-01-01", { maxCount: 3 })).toHaveLength(3);
    expect(occurrences({ type: "MONTHLY" }, "2026-01-10", "2030-01-01", { maxCount: 0 })).toHaveLength(0);
  });

  it("falls back safely on bad stored JSON", () => {
    expect(parseRecurrence("not json")).toEqual({ type: "MONTHLY" });
    expect(parseRecurrence('{"type":"EVERY_N_MONTHS","n":0}')).toEqual({ type: "MONTHLY" });
    expect(parseDueRule("{}")).toEqual({ type: "AFTER_STATEMENT", days: 21 });
  });
});

describe("credit card cycles", () => {
  it("fixed due day after the statement day: same month", () => {
    const c = cardCycles(5, { type: "FIXED_DAY", day: 25 }, "2026-12-01", "2027-02-28");
    expect(c.map((x) => [x.statementDate, x.dueDate])).toEqual([
      ["2026-12-05", "2026-12-25"],
      ["2027-01-05", "2027-01-25"],
      ["2027-02-05", "2027-02-25"],
    ]);
  });

  it("fixed due day before the statement day: following month", () => {
    const c = cardCycles(20, { type: "FIXED_DAY", day: 10 }, "2026-12-01", "2027-01-31");
    // The November statement's payment (10 Dec) is the first one on/after 1 Dec.
    expect(c.map((x) => [x.cycleKey, x.statementDate, x.dueDate])).toEqual([
      ["2026-11", "2026-11-20", "2026-12-10"],
      ["2026-12", "2026-12-20", "2027-01-10"],
      ["2027-01", "2027-01-20", "2027-02-10"],
    ]);
  });

  it("N days after the statement crosses month and year ends", () => {
    const c = cardCycles(28, { type: "AFTER_STATEMENT", days: 21 }, "2026-12-01", "2027-01-31");
    // November's statement is paid in December, so its cycle is included too.
    expect(c.map((x) => [x.statementDate, x.dueDate])).toEqual([
      ["2026-11-28", "2026-12-19"],
      ["2026-12-28", "2027-01-18"],
      ["2027-01-28", "2027-02-18"],
    ]);
  });

  it("statement on the 31st clamps in short months", () => {
    const c = cardCycles(31, { type: "AFTER_STATEMENT", days: 15 }, "2027-02-01", "2027-04-30");
    expect(c.map((x) => x.statementDate)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("stops at the card's end date", () => {
    const c = cardCycles(5, { type: "FIXED_DAY", day: 25 }, "2026-12-01", "2027-12-31", "2027-01-31");
    expect(c.map((x) => x.cycleKey)).toEqual(["2026-12", "2027-01"]);
  });
});
