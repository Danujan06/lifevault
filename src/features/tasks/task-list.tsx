"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, Clock, ListTodo, MoreHorizontal, Pencil, Plus, Repeat, Trash2 } from "@/components/icons";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { daysUntil, formatIsoDate, todayIso } from "@/lib/format";
import { urgencyOf } from "@/lib/payment-meta";
import { payKeys } from "@/features/payments/api";
import { DueActionsSheet, useDueActions } from "@/features/payments/due-row";
import { UrgencyBadge } from "@/features/payments/urgency-badge";
import { errorMessage } from "@/features/vault/api";
import { REPEAT_LABEL, taskKeys, useTasks, type TaskDTO } from "./api";
import { TaskDialog } from "./task-dialog";

/** All to-dos: next date, repeat, the same Done / Undo / Snooze / Skip as Home, edit and delete. */
export function TaskList() {
  const qc = useQueryClient();
  const params = useSearchParams();
  const { data, isLoading, error } = useTasks();
  const [editing, setEditing] = useState<TaskDTO | null>(null);
  const [open, setOpen] = useState(false);

  // Quick Capture links here with ?new=1.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (params.get("new") === "1") setOpen(true);
  }, [params]);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: taskKeys.all }), qc.invalidateQueries({ queryKey: payKeys.all })]);

  async function remove(t: TaskDTO) {
    if (!confirm(`Delete "${t.title}"? Upcoming reminders are removed; done ones stay in the history.`)) return;
    try {
      await api(`/api/tasks/${t.id}`, { method: "DELETE" });
      await refresh();
      toast.success("Deleted");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  // No open occurrence means done, unless it starts beyond the reminder horizon (about 13 months).
  const today = todayIso();
  const startsLater = (t: TaskDTO) => !t.next && t.startDate > today;
  const open_ = (data ?? []).filter((t) => t.next || startsLater(t));
  const finished = (data ?? []).filter((t) => !t.next && !startsLater(t));

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">To-dos</h1>
          <p className="text-muted-foreground mt-1 text-sm">One-off and repeating reminders. Add one from any day in the calendar, too.</p>
        </div>
        <Button onClick={() => (setEditing(null), setOpen(true))}>
          <Plus />
          Add
        </Button>
      </div>

      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
      {error && <p className="text-destructive text-sm">Couldn&apos;t load to-dos.</p>}
      {data && data.length === 0 && (
        <div className="rounded-xl border border-dashed px-6 py-12 text-center">
          <ListTodo className="text-primary mx-auto mb-3 size-8" />
          <p className="font-medium">No to-dos yet</p>
          <p className="text-muted-foreground mt-1 text-sm">Renew the gas, call the plumber, pay the school fees every month…</p>
        </div>
      )}

      <ul className="divide-y rounded-xl border" data-testid="task-list">
        {[...open_, ...finished].map((t) => (
          <TaskRow key={t.id} t={t} startsLater={startsLater(t)} onEdit={() => (setEditing(t), setOpen(true))} onDelete={() => remove(t)} />
        ))}
      </ul>

      <TaskDialog open={open} onOpenChange={setOpen} task={editing} key={editing?.id ?? "new"} />
    </div>
  );
}

function TaskRow({ t, startsLater, onEdit, onDelete }: { t: TaskDTO; startsLater: boolean; onEdit: () => void; onDelete: () => void }) {
  const days = t.next ? daysUntil(t.next.dueDate) : null;
  const snoozed = t.next?.snoozedUntil && t.next.snoozedUntil > todayIso() ? t.next.snoozedUntil : "";
  return (
    <li className="flex items-center gap-3 p-3" data-testid="task-row">
      <div className="min-w-0 flex-1">
        <p className={t.next || startsLater ? "truncate font-medium" : "text-muted-foreground truncate font-medium line-through"}>{t.title}</p>
        <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {t.next && days !== null ? (
            <UrgencyBadge urgency={urgencyOf(days, false)} daysLeft={days} dueDate={t.next.dueDate} />
          ) : startsLater ? (
            <span>Starts {formatIsoDate(t.startDate)}</span>
          ) : (
            <span>{t.lastResolved?.status === "SKIPPED" ? "Skipped" : "Done"}</span>
          )}
          {snoozed && <span>Snoozed until {formatIsoDate(snoozed)}</span>}
          {t.time && (
            <span className="flex items-center gap-1">
              <Clock className="size-3" />
              {t.time}
            </span>
          )}
          {t.repeat !== "NONE" && (
            <span className="flex items-center gap-1">
              <Repeat className="size-3" />
              {REPEAT_LABEL[t.repeat]} from {formatIsoDate(t.startDate)}
            </span>
          )}
        </div>
      </div>
      {t.next ? (
        // Edit and Delete live in the menu here, so the title keeps its room on a phone.
        <OpenActions title={t.title} dueId={t.next.id} repeating={t.repeat !== "NONE"} onEdit={onEdit} onDelete={onDelete} />
      ) : (
        <>
          {t.lastResolved && !startsLater && <UndoButton dueId={t.lastResolved.id} title={t.title} />}
          <Button variant="ghost" size="icon" className="size-9" onClick={onEdit} aria-label={`Edit ${t.title}`}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon" className="text-destructive size-9" onClick={onDelete} aria-label={`Delete ${t.title}`}>
            <Trash2 />
          </Button>
        </>
      )}
    </li>
  );
}

/** Done (with Undo on the toast) and the Snooze / Skip sheet as on Home, plus Edit and Delete. */
function OpenActions({
  title,
  dueId,
  repeating,
  onEdit,
  onDelete,
}: {
  title: string;
  dueId: string;
  repeating: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const a = useDueActions({ id: dueId, kind: "TASK" });
  const [menu, setMenu] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" className="h-9" onClick={() => a.done(repeating ? "Done; next one scheduled" : "Marked done")}>
        <Check />
        Done
      </Button>
      <Button variant="ghost" size="icon" className="size-9" onClick={() => setMenu(true)} aria-label={`More actions for ${title}`}>
        <MoreHorizontal />
      </Button>
      <DueActionsSheet title={title} open={menu} onOpenChange={setMenu} actions={a}>
        <Button variant="outline" className="h-11 justify-start" onClick={() => (setMenu(false), onEdit())}>
          <Pencil />
          Edit
        </Button>
        <Button variant="outline" className="text-destructive h-11 justify-start" onClick={() => (setMenu(false), onDelete())}>
          <Trash2 />
          Delete
        </Button>
      </DueActionsSheet>
    </>
  );
}

/** A finished one-off can be reopened from the list, like a resolved row on Home. */
function UndoButton({ dueId, title }: { dueId: string; title: string }) {
  const a = useDueActions({ id: dueId, kind: "TASK" });
  return (
    <Button variant="ghost" size="sm" onClick={a.undo} aria-label={`Undo ${title}`}>
      Undo
    </Button>
  );
}
