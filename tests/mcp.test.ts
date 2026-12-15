import { describe, expect, it } from "vitest";
import { toMcpItem } from "@/server/mcp/filter";
import { mcpKeyMatches } from "@/server/mcp/key";
import type { TimelineItem } from "@/server/payments/service";

const KEY = "k".repeat(43);

describe("mcpKeyMatches", () => {
  it("accepts the right bearer key", () => {
    expect(mcpKeyMatches(`Bearer ${KEY}`, KEY)).toBe(true);
    expect(mcpKeyMatches(`bearer ${KEY}`, KEY)).toBe(true);
  });
  it("refuses a wrong, missing or malformed key", () => {
    expect(mcpKeyMatches(`Bearer ${KEY}x`, KEY)).toBe(false);
    expect(mcpKeyMatches(null, KEY)).toBe(false);
    expect(mcpKeyMatches(KEY, KEY)).toBe(false);
    expect(mcpKeyMatches("Bearer ", KEY)).toBe(false);
  });
  it("refuses everything when no key (or a short one) is configured", () => {
    expect(mcpKeyMatches(`Bearer ${KEY}`, undefined)).toBe(false);
    expect(mcpKeyMatches("Bearer short", "short")).toBe(false);
  });
});

describe("toMcpItem", () => {
  const item = {
    id: "d1",
    sourceType: "OBLIGATION",
    sourceId: "o1",
    kind: "PAYMENT",
    title: "Electricity",
    dueDate: "2026-12-20",
    seqNo: 3,
    expectedAmount: "4500.00",
    currency: "LKR",
    lowUrgency: false,
    status: "OPEN",
    snoozedUntil: "",
    resolvedAt: "",
    daysLeft: 5,
    urgency: "soon7",
    sourceKind: "UTILITY",
    snoozed: false,
    // A field the allow-list doesn't know must never come through.
    secretValue: "1234-5678",
  } as unknown as TimelineItem;

  it("keeps only allow-listed fields and adds a deep link", () => {
    expect(toMcpItem(item, "https://lv.example", false)).toEqual({
      id: "d1",
      title: "Electricity",
      kind: "PAYMENT",
      category: "UTILITY",
      due_date: "2026-12-20",
      days_left: 5,
      urgency: "soon7",
      amount: "4500.00",
      currency: "LKR",
      open_url: "https://lv.example/due/d1",
    });
  });
  it("drops amounts in minimal mode", () => {
    const out = toMcpItem(item, "https://lv.example", true);
    expect(out.amount).toBeUndefined();
    expect(out.currency).toBeUndefined();
  });
});
