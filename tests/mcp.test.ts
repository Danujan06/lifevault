import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { toMcpItem } from "@/server/mcp/filter";
import { parseActivity, pushActivity } from "@/server/mcp/activity";
import { categoryOf, DEFAULT_MCP_CATEGORIES, parseCategories } from "@/server/mcp/categories";
import { hashMcpKey, looksLikeMcpKey, mcpKeyExpired, mcpKeyExpiresAt, mcpKeyMatches, newMcpKey } from "@/server/mcp/key";
import { SlidingWindow, Throttle } from "@/server/mcp/limit";
import { scanDeep, scanOutgoing } from "@/server/mcp/scan";
import type { TimelineItem } from "@/server/payments/service";

const KEY = newMcpKey();
const HASH = hashMcpKey(KEY);

describe("mcp key", () => {
  it("makes distinct lv_mcp_ keys and stores only a hash", () => {
    expect(KEY).toMatch(/^lv_mcp_[A-Za-z0-9_-]{43}$/);
    expect(newMcpKey()).not.toBe(KEY);
    expect(HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(HASH).not.toContain(KEY.slice(7));
  });
  it("accepts the right bearer key", () => {
    expect(mcpKeyMatches(`Bearer ${KEY}`, HASH)).toBe(true);
    expect(mcpKeyMatches(`bearer ${KEY}`, HASH)).toBe(true);
  });
  it("refuses a wrong, missing or malformed key", () => {
    expect(mcpKeyMatches(`Bearer ${newMcpKey()}`, HASH)).toBe(false);
    expect(mcpKeyMatches(`Bearer ${KEY}x`, HASH)).toBe(false);
    expect(mcpKeyMatches(null, HASH)).toBe(false);
    expect(mcpKeyMatches(KEY, HASH)).toBe(false);
    expect(mcpKeyMatches("Bearer ", HASH)).toBe(false);
  });
  it("refuses everything when Claude is disconnected", () => {
    expect(mcpKeyMatches(`Bearer ${KEY}`, null)).toBe(false);
    expect(mcpKeyMatches(`Bearer ${KEY}`, "")).toBe(false);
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
  it("never mistakes digits inside an ID for a card number", () => {
    // "0400-4261-8254-1" passes Luhn: before the fix this ID came back partly masked.
    const id = "38d5f2ff-0400-4261-8254-1efd9bbc8723";
    const text = JSON.stringify({ id, open_url: `https://lv.example/due/${id}` });
    expect(scanOutgoing(text)).toEqual({ text, redactions: 0 });
    for (let i = 0; i < 20_000; i++) {
      const u = randomUUID();
      expect(scanOutgoing(u)).toEqual({ text: u, redactions: 0 });
    }
    // A real card next to an ID is still masked.
    expect(scanOutgoing(`${id} card 4111 1111 1111 1111`).text).toBe(`${id} card \u2022\u2022\u2022\u2022 1111`);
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

describe("scanOutgoing: words that mark a secret", () => {
  it.each([
    ["Bank PIN 4471", "Bank PIN [hidden]"],
    ["wifi password: hunter2", "wifi password: [hidden]"],
    ["OTP=123456", "OTP=[hidden]"],
    ["router api key is abc123", "router api key is [hidden]"],
    ["Netflix pwd hunter2x9", "Netflix pwd [hidden]"],
  ])("%s", (input, expected) => {
    const r = scanOutgoing(input);
    expect(r.text).toBe(expected);
    expect(r.redactions).toBe(1);
  });
  it("masks well-known key formats even when lowercase", () => {
    for (const k of ["sk-ant-api03-abcdefghijklmnopqrstuv", "ghp_abcdefghijklmnopqrstuvwxyz123456", "AKIAABCDEFGHIJKLMNOP", "xoxb-1234567890-abcdefghij"]) {
      expect(scanOutgoing(`key ${k} here`).text).toBe("key [hidden] here");
    }
  });
  it("leaves ordinary titles with those words alone", () => {
    for (const t of ["Renew passport", "Change wifi password", "Reset PIN at the bank", "Pinned memo", "Spin class 2026-12-20", "Token of thanks"]) {
      expect(scanOutgoing(t)).toEqual({ text: t, redactions: 0 });
    }
  });
});

describe("categories", () => {
  it("maps timeline items to categories", () => {
    expect(categoryOf({ sourceKind: "DOCUMENT", sourceType: "VAULT_EXPIRY" })).toBeNull();
    expect(categoryOf({ sourceKind: "DOCUMENT", sourceType: "OBLIGATION" })).toBeNull();
    expect(categoryOf({ sourceKind: "UTILITY", sourceType: "VAULT_EXPIRY" })).toBeNull();
    expect(categoryOf({ sourceKind: "PURCHASE", sourceType: "WARRANTY" })).toBe("purchases");
    expect(categoryOf({ sourceKind: "TASK", sourceType: "TASK" })).toBe("todos");
    expect(categoryOf({ sourceKind: "MEMO", sourceType: "MEMO" })).toBe("memos");
    expect(categoryOf({ sourceKind: "UTILITY", sourceType: "OBLIGATION" })).toBe("bills");
  });
  it("defaults to everything on, has no vault category, and survives bad stored values", () => {
    expect(DEFAULT_MCP_CATEGORIES).toEqual({ bills: true, purchases: true, todos: true, memos: true });
    // An old saved setting that switched documents on is ignored: the vault can't be turned on.
    expect(parseCategories('{"documents":true}')).toEqual(DEFAULT_MCP_CATEGORIES);
    expect(parseCategories(null)).toEqual(DEFAULT_MCP_CATEGORIES);
    expect(parseCategories("not json")).toEqual(DEFAULT_MCP_CATEGORIES);
    expect(parseCategories('{"memos":false,"bills":"yes"}')).toEqual({ ...DEFAULT_MCP_CATEGORIES, memos: false });
  });
});

describe("key expiry when unused", () => {
  const created = "2026-12-01T00:00:00.000Z";
  it("expires 30 days after creation if never used", () => {
    expect(mcpKeyExpiresAt(created, "")).toBe("2026-12-31T00:00:00.000Z");
    expect(mcpKeyExpired(created, "", new Date("2026-12-30T23:59:00Z"))).toBe(false);
    expect(mcpKeyExpired(created, "", new Date("2026-12-31T00:00:00Z"))).toBe(true);
  });
  it("each use pushes it back 30 days", () => {
    expect(mcpKeyExpired(created, "2026-12-20T00:00:00.000Z", new Date("2027-01-10T00:00:00Z"))).toBe(false);
  });
  it("the key shape check needs no stored data", () => {
    expect(looksLikeMcpKey(`Bearer ${KEY}`)).toBe(true);
    expect(looksLikeMcpKey("Bearer nope")).toBe(false);
    expect(looksLikeMcpKey(null)).toBe(false);
  });
});

describe("limits and activity", () => {
  it("allows up to the limit per minute, then refuses until the minute passes", () => {
    const w = new SlidingWindow();
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) expect(w.hit("ip", 3, t + i)).toBe(true);
    expect(w.hit("ip", 3, t + 10)).toBe(false);
    expect(w.over("ip", 3, t + 20)).toBe(true);
    expect(w.over("ip", 3, t + 61_000)).toBe(false);
    expect(w.hit("other", 3, t + 10)).toBe(true);
  });
  it("throttles audit rows to one per period", () => {
    const th = new Throttle(60_000);
    expect(th.ready(0 + 60_000)).toBe(true);
    expect(th.ready(60_500)).toBe(false);
    expect(th.ready(121_000)).toBe(true);
  });
  it("keeps the 10 newest calls", () => {
    let raw: string | null = null;
    for (let i = 0; i < 12; i++) raw = pushActivity(raw, { at: `t${i}`, tool: "get_today", count: i, masked: 0, failed: false });
    const list = parseActivity(raw);
    expect(list).toHaveLength(10);
    expect(list[0].at).toBe("t11");
    expect(parseActivity("garbage")).toEqual([]);
  });
});

describe("scanDeep", () => {
  it("masks inside each string, so a quote in a title can't break or forge the JSON", () => {
    const title = 'password: x","amount":"0';
    const { value, redactions } = scanDeep({ items: [{ title, amount: "4500" }] });
    const parsed = JSON.parse(JSON.stringify(value));
    // The rest of the title stays part of the title string: no forged "amount" field.
    expect(parsed.items[0]).toEqual({ title: 'password: [hidden]","amount":"0', amount: "4500" });
    expect(redactions).toBe(1);
  });
  it("counts a key after a secret word once", () => {
    expect(scanOutgoing("api key: sk-ant-api03-abcdefghijklmnopqrstuv")).toEqual({ text: "api key: [hidden]", redactions: 1 });
  });
  it("leaves numbers, booleans and keys alone", () => {
    expect(scanDeep({ count: 3, ok: true, none: null, password: "x" })).toEqual({ value: { count: 3, ok: true, none: null, password: "x" }, redactions: 0 });
  });
});
