import type { TimelineItem } from "@/server/payments/service";

/** What kinds of items Claude may see. Chosen in Settings → Claude. */
export const MCP_CATEGORIES = ["bills", "documents", "purchases", "todos", "memos"] as const;
export type McpCategory = (typeof MCP_CATEGORIES)[number];
export type McpCategories = Record<McpCategory, boolean>;

/** Memos hold the most free text, so they start hidden. */
export const DEFAULT_MCP_CATEGORIES: McpCategories = { bills: true, documents: true, purchases: true, todos: true, memos: false };

export function categoryOf(item: Pick<TimelineItem, "sourceKind">): McpCategory {
  switch (item.sourceKind) {
    case "DOCUMENT":
      return "documents";
    case "PURCHASE":
      return "purchases";
    case "TASK":
      return "todos";
    case "MEMO":
      return "memos";
    default:
      return "bills"; // obligations: utilities, loans, insurance, subscriptions, custom
  }
}

/** Reads the stored JSON; anything missing or unreadable falls back to the defaults. */
export function parseCategories(raw: string | null): McpCategories {
  let stored: Partial<Record<string, unknown>> = {};
  try {
    stored = raw ? JSON.parse(raw) : {};
  } catch {
    stored = {};
  }
  const out = { ...DEFAULT_MCP_CATEGORIES };
  for (const c of MCP_CATEGORIES) if (typeof stored?.[c] === "boolean") out[c] = stored[c] as boolean;
  return out;
}
