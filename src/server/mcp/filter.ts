import type { TimelineItem } from "@/server/payments/service";

/**
 * What Claude may see of a timeline item. Built field by field (an allow-list), so a field added
 * to TimelineItem later never leaks through the connector by accident.
 */
export interface McpTimelineItem {
  id: string;
  title: string;
  kind: string;
  category: string;
  due_date: string;
  days_left: number;
  urgency: string;
  amount?: string;
  currency?: string;
  open_url: string;
}

export function toMcpItem(item: TimelineItem, origin: string, minimal: boolean): McpTimelineItem {
  const out: McpTimelineItem = {
    id: item.id,
    title: item.title,
    kind: item.kind,
    category: item.sourceKind,
    due_date: item.dueDate,
    days_left: item.daysLeft,
    urgency: item.urgency,
    open_url: `${origin}/due/${encodeURIComponent(item.id)}`,
  };
  if (!minimal && item.expectedAmount) {
    out.amount = item.expectedAmount;
    out.currency = item.currency;
  }
  return out;
}
