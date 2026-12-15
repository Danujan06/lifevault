import { describe, expect, it } from "vitest";
import { toMcpItem } from "@/server/mcp/filter";
import { mcpKeyMatches } from "@/server/mcp/key";
import { scanOutgoing } from "@/server/mcp/scan";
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

describe("scanOutgoing", () => {
  it("masks card numbers, keeping the last 4", () => {
    const r = scanOutgoing('{"title":"Card 4111 1111 1111 1111 and 5500-0000-0000-0004"}');
    expect(r.text).toBe('{"title":"Card \u2022\u2022\u2022\u2022 1111 and \u2022\u2022\u2022\u2022 0004"}');
    expect(r.redactions).toBe(2);
  });
  it("masks LifeVault ciphertext and random-looking keys", () => {
    const r = scanOutgoing("a enc:v1:k1:AbC+/=_- b sk_live_9fQ2xLm8RtY7wPz3KdN5vB1c c");
    expect(r.text).toBe("a [hidden] b [hidden] c");
    expect(r.redactions).toBe(2);
  });
  it("leaves ordinary output alone", () => {
    const text = JSON.stringify({
      id: "c2888551-5f4a-4aa6-93d4-25707bd168c6",
      title: "Renew driving licence",
      amount: "4500.00",
      phone: "0771234567",
      due_date: "2026-12-17",
      open_url: "https://lv.example/due/c2888551-5f4a-4aa6-93d4-25707bd168c6",
    });
    expect(scanOutgoing(text)).toEqual({ text, redactions: 0 });
  });
});
