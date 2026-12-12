"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlarmClockOff, Check, MoreHorizontal, SkipForward } from "@/components/icons";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatIsoDate, formatMoney, todayIso } from "@/lib/format";
import { doneMessage, timelineMeta } from "@/lib/timeline-meta";
import { addDays } from "@/server/reminders/dates";
import { cn } from "@/lib/utils";
import { taskKeys } from "@/features/tasks/api";
import { errorMessage, vaultKeys } from "@/features/vault/api";
import { dueAction, payKeys, type TimelineItem } from "./api";
import { PayDialog } from "./pay-dialog";
import { UrgencyBadge } from "./urgency-badge";

/**
 * Done, skip, snooze and undo for one due item, shared by Home, the calendar and To-dos so a
 * slip can be undone wherever it happened. Every view that shows due items is refreshed.
 */
export function useDueActions(item: Pick<TimelineItem, "id" | "kind">) {
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all(
      [payKeys.all, vaultKeys.all, taskKeys.all, ["purchases"], ["memos"]].map((queryKey) => qc.invalidateQueries({ queryKey })),
    );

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
    done: (message = doneMessage(item.kind)) => run({ action: "done" }, message),
    skip: () => run({ action: "skip" }, "Skipped"),
    snooze: (days: number) => run({ action: "snooze", until: addDays(todayIso(), days) }, `Snoozed until ${formatIsoDate(addDays(todayIso(), days))}`, false),
  };
}

/** One timeline item with its main action button and a menu for the rest. */
export function DueRow({ item, showSource = true }: { item: TimelineItem; showSource?: boolean }) {
  const a = useDueActions(item);
  const [payOpen, setPayOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const meta = timelineMeta(item);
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
          <Button size="sm" variant="outline" className="h-9" onClick={() => a.done()}>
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
      <DueActionsSheet title={item.title} open={menu} onOpenChange={setMenu} actions={a} payable={payable} />
    </li>
  );
}

/** The "more actions" sheet: snooze, skip and (for payments) done without a payment. */
export function DueActionsSheet({
  title,
  open,
  onOpenChange,
  actions: a,
  payable = false,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: ReturnType<typeof useDueActions>;
  payable?: boolean;
  /** Extra buttons at the end (To-dos adds Edit and Delete). */
  children?: React.ReactNode;
}) {
  const close = () => onOpenChange(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="pb-safe mx-auto max-w-md rounded-t-2xl">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="grid gap-2 px-4 pb-6">
          {[
            { label: "Snooze until tomorrow", days: 1 },
            { label: "Snooze 3 days", days: 3 },
            { label: "Snooze 1 week", days: 7 },
          ].map((s) => (
            <Button key={s.days} variant="outline" className="h-11 justify-start" onClick={() => (close(), a.snooze(s.days))}>
              <AlarmClockOff />
              {s.label}
            </Button>
          ))}
          {payable && (
            <Button variant="outline" className="h-11 justify-start" onClick={() => (close(), a.done())}>
              <Check />
              Mark done without recording a payment
            </Button>
          )}
          <Button variant="outline" className="h-11 justify-start" onClick={() => (close(), a.skip())}>
            <SkipForward />
            Skip this one
          </Button>
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
