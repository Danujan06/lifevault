import { Badge } from "@/components/ui/badge";
import type { Urgency } from "@/lib/payment-meta";
import { formatIsoDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export function whenText(daysLeft: number, dueDate: string): string {
  if (daysLeft < -1) return `${-daysLeft} days overdue`;
  if (daysLeft === -1) return "1 day overdue";
  if (daysLeft === 0) return "Due today";
  if (daysLeft === 1) return "Due tomorrow";
  if (daysLeft <= 14) return `In ${daysLeft} days`;
  return formatIsoDate(dueDate);
}

/** Colour-coded urgency: overdue red · within 3 days amber · within 7 days teal (primary) · later grey. */
export function UrgencyBadge({ urgency, daysLeft, dueDate, className }: { urgency: Urgency; daysLeft: number; dueDate: string; className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "shrink-0 font-normal",
        urgency === "overdue" && "border-destructive/40 bg-destructive/10 text-destructive",
        urgency === "soon3" && "border-warning/50 bg-warning/15 text-foreground",
        urgency === "soon7" && "border-primary/30 bg-primary/10 text-foreground",
        urgency === "later" && "text-muted-foreground",
        className,
      )}
    >
      {whenText(daysLeft, dueDate)}
    </Badge>
  );
}
