import { Badge } from "@/components/ui/badge";
import { formatIsoDate } from "@/lib/format";
import { WARRANTY_STATUS_META, type WarrantyStatus } from "@/lib/warranty";
import { cn } from "@/lib/utils";

export function WarrantyBadge({ status, className }: { status: WarrantyStatus; className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "shrink-0 font-normal",
        status === "ACTIVE" && "border-success/40 bg-success/10 text-foreground",
        status === "EXPIRING" && "border-warning/50 bg-warning/15 text-foreground",
        status === "EXPIRED" && "border-destructive/40 bg-destructive/10 text-destructive",
        status === "CLAIMED" && "border-primary/30 bg-primary/10 text-foreground",
        status === "NONE" && "text-muted-foreground",
        className,
      )}
      data-testid="warranty-status"
    >
      {WARRANTY_STATUS_META[status].label}
    </Badge>
  );
}

function leftText(daysLeft: number, expiry: string): string {
  if (daysLeft < 0) return `Ended ${formatIsoDate(expiry)}`;
  if (daysLeft === 0) return "Ends today";
  if (daysLeft < 60) return `${daysLeft} day${daysLeft === 1 ? "" : "s"} left · ends ${formatIsoDate(expiry)}`;
  const months = Math.floor(daysLeft / 30.44);
  return `${months} month${months === 1 ? "" : "s"} left · ends ${formatIsoDate(expiry)}`;
}

/** Bar of warranty time remaining (full = just bought, empty = ended). */
export function WarrantyBar({
  item,
  className,
}: {
  item: { remainingPct: number | null; daysLeft: number | null; warrantyExpiry: string; status: WarrantyStatus; claimedAt: string; itemName: string };
  className?: string;
}) {
  if (item.remainingPct === null || item.daysLeft === null) return null;
  const pct = item.status === "CLAIMED" ? 0 : item.remainingPct;
  return (
    <div className={className}>
      <div
        className="bg-muted h-1.5 overflow-hidden rounded-full"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Warranty time left for ${item.itemName}`}
      >
        <div
          className={cn(
            "h-full",
            item.status === "ACTIVE" && "bg-success",
            item.status === "EXPIRING" && "bg-warning",
            (item.status === "EXPIRED" || item.status === "CLAIMED") && "bg-muted-foreground/40",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-muted-foreground mt-1 text-xs">
        {item.status === "CLAIMED" ? `Claimed ${formatIsoDate(item.claimedAt)}` : leftText(item.daysLeft, item.warrantyExpiry)}
      </p>
    </div>
  );
}
