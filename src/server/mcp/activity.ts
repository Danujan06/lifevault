/** The last few connector calls, kept in the "mcp_activity" setting for the Settings card. */
export interface McpActivity {
  at: string;
  tool: string;
  count: number;
  masked: number;
  failed: boolean;
}

export const ACTIVITY_LIMIT = 10;

export function parseActivity(raw: string | null): McpActivity[] {
  try {
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? (v as McpActivity[]).slice(0, ACTIVITY_LIMIT) : [];
  } catch {
    return [];
  }
}

/** Newest first, capped at ACTIVITY_LIMIT. */
export function pushActivity(raw: string | null, entry: McpActivity): string {
  return JSON.stringify([entry, ...parseActivity(raw)].slice(0, ACTIVITY_LIMIT));
}
