"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlarmClockOff, Check, FileText, MoreHorizontal, SkipForward } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatIsoDate, formatMoney, todayIso } from "@/lib/format";
import { OBLIGATION_META } from "@/lib/payment-meta";
import { addDays } from "@/server/reminders/dates";
import { cn } from "@/lib/utils";
import { errorMessage, vaultKeys } from "@/features/vault/api";
import { dueAction, payKeys, type TimelineItem } from "./api";
import { PayDialog } from "./pay-dialog";
import { UrgencyBadge } from "./urgency-badge";

export function useDueActions(item: TimelineItem) {
  const qc = useQueryClient();
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: payKeys.all }), qc.invalidateQueries({ queryKey: vaultKeys.all })]);

  async function run(body: Parameters<typeof dueAction>[1], message: string, undoable = true) {
    try {
      await dueAction(item.id, body);
      await refresh();
      toast.success(message, undoable ? { action: { label: "Undo", onClick: () => void undo() } } : undefined);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function undo() {
    try {
      await dueAction(item.id, { action: "reopen" });
      await refresh();
      toast.success("Undone");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return {
    refresh,
    undo,
    done: () => run({ action: "done" }, item.kind === "EXPIRY" ? "Marked as handled" : "Marked done"),
    skip: () => run({ action: "skip" }, "Skipped"),
    snooze: (days: number) => run({ action: "snooze", until: addDays(todayIso(), days) }, `Snoozed until ${formatIsoDate(addDays(todayIso(), days))}`, false),
  };
}

/** One timeline item with its main action button and a menu for the rest. */
export function DueRow({ item, showSource = true }: { item: TimelineItem; showSource?: boolean }) {
  const a = useDueActions(item);
  const [payOpen, setPayOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const meta = item.sourceKind === "DOCUMENT" ? { icon: FileText, label: "Document" } : OBLIGATION_META[item.sourceKind];
  const Icon = meta.icon;
  const payable = item.kind === "PAY" || item.kind === "CONFIRM_DEBIT";
  const resolved = item.status !== "OPEN";

  return (
    <li className="flex items-center gap-3 py-3" data-testid="due-row">
      <div className="bg-primary/10 text-primary hidden size-9 shrink-0 items-center justify-center rounded-lg sm:flex">
        <Icon className="size-4" />
      </div>
      <Link href={`/due/${item.id}`} className="min-w-0 flex-1">
        <p className={cn("truncate text-sm font-medium", resolved && "text-muted-foreground line-through")}>{item.title}</p>
        <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {resolved ? (
            <span>{item.status === "DONE" ? "Done" : "Skipped"} · due {formatIsoDate(item.dueDate)}</span>
          ) : (
            <UrgencyBadge urgency={item.urgency} daysLeft={item.daysLeft} dueDate={item.dueDate} />
          )}
          {item.expectedAmount && <span>{formatMoney(Number(item.expectedAmount), item.currency || "LKR")}</span>}
          {item.kind === "CONFIRM_DEBIT" && <span>Auto-debit</span>}
          {showSource && item.snoozed && <span>Snoozed</span>}
        </div>
      </Link>
      {!resolved &&
        (payable ? (
          <Button size="sm" className="h-9" onClick={() => setPayOpen(true)}>
            {item.kind === "CONFIRM_DEBIT" ? "Confirm" : "Pay"}
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="h-9" onClick={a.done}>
            <Check />
            Done
          </Button>
        ))}
      {!resolved && (
        <Button variant="ghost" size="icon" className="size-9" onClick={() => setMenu(true)} aria-label={`More actions for ${item.title}`}>
          <MoreHorizontal />
        </Button>
      )}
      {resolved && (
        <Button variant="ghost" size="sm" onClick={a.undo}>
          Undo
        </Button>
      )}

      <PayDialog
        item={item}
        open={payOpen}
        onOpenChange={setPayOpen}
        onPaid={() => {
          void a.refresh();
          toast.success(item.kind === "CONFIRM_DEBIT" ? "Debit confirmed" : "Marked paid", { action: { label: "Undo", onClick: () => void a.undo() } });
        }}
      />
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="bottom" className="pb-safe mx-auto max-w-md rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>{item.title}</SheetTitle>
          </SheetHeader>
          <div className="grid gap-2 px-4 pb-6">
            {[
              { label: "Snooze until tomorrow", days: 1 },
              { label: "Snooze 3 days", days: 3 },
              { label: "Snooze 1 week", days: 7 },
            ].map((s) => (
              <Button key={s.days} variant="outline" className="h-11 justify-start" onClick={() => (setMenu(false), a.snooze(s.days))}>
                <AlarmClockOff />
                {s.label}
              </Button>
            ))}
            {payable && (
              <Button variant="outline" className="h-11 justify-start" onClick={() => (setMenu(false), a.done())}>
                <Check />
                Mark done without recording a payment
              </Button>
            )}
            <Button variant="outline" className="h-11 justify-start" onClick={() => (setMenu(false), a.skip())}>
              <SkipForward />
              Skip this one
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </li>
  );
}
