import { Badge } from "@/components/ui/badge";
import { daysUntil, formatIsoDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export function expiryState(iso: string, now = new Date()) {
  if (!iso) return null;
  const days = daysUntil(iso, now);
  if (days < 0) return { days, tone: "expired" as const, text: `Expired ${formatIsoDate(iso)}` };
  if (days === 0) return { days, tone: "urgent" as const, text: "Expires today" };
  if (days <= 30) return { days, tone: "urgent" as const, text: `Expires in ${days} day${days === 1 ? "" : "s"}` };
  if (days <= 90) return { days, tone: "soon" as const, text: `Expires in ${days} days` };
  return { days, tone: "ok" as const, text: `Expires ${formatIsoDate(iso)}` };
}

export function ExpiryBadge({ iso, className }: { iso: string; className?: string }) {
  const s = expiryState(iso);
  if (!s) return null;
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal",
        s.tone === "expired" && "border-destructive/40 bg-destructive/10 text-destructive",
        s.tone === "urgent" && "border-warning/50 bg-warning/15 text-foreground",
        s.tone === "soon" && "border-primary/30 bg-primary/10 text-foreground",
        s.tone === "ok" && "text-muted-foreground",
        className,
      )}
    >
      {s.text}
    </Badge>
  );
}
