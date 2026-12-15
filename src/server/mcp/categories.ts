import type { TimelineItem } from "@/server/payments/service";

/**
 * What kinds of items Claude may see. Chosen in Settings → Claude.
 * The vault is deliberately not one of them: nothing from it (not even a document's name or
 * expiry date) ever goes to Claude, whatever the settings say.
 */
export const MCP_CATEGORIES = ["bills", "purchases", "todos", "memos"] as const;
export type McpCategory = (typeof MCP_CATEGORIES)[number];
export type McpCategories = Record<McpCategory, boolean>;

export const DEFAULT_MCP_CATEGORIES: McpCategories = { bills: true, purchases: true, todos: true, memos: true };

/** The item's category, or null for anything from the vault, which is never shared. */
export function categoryOf(item: Pick<TimelineItem, "sourceKind" | "sourceType">): McpCategory | null {
  if (item.sourceType === "VAULT_EXPIRY") return null;
  switch (item.sourceKind) {
    case "DOCUMENT":
      return null;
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
