"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, Clock, ListTodo, Pencil, Plus, Repeat, Trash2 } from "@/components/icons";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { daysUntil, formatIsoDate, todayIso } from "@/lib/format";
import { urgencyOf } from "@/lib/payment-meta";
import { dueAction } from "@/features/payments/api";
import { UrgencyBadge } from "@/features/payments/urgency-badge";
import { errorMessage } from "@/features/vault/api";
import { REPEAT_LABEL, taskKeys, useTasks, type TaskDTO } from "./api";
import { TaskDialog } from "./task-dialog";

/** All to-dos: next date, repeat, quick Done, edit and delete. */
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

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: taskKeys.all }), qc.invalidateQueries({ queryKey: ["payments"] })]);

  async function done(t: TaskDTO) {
    if (!t.next) return;
    try {
      await dueAction(t.next.id, { action: "done" });
      await refresh();
      toast.success(t.repeat === "NONE" ? "Done" : "Done; next one scheduled");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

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
        {[...open_, ...finished].map((t) => {
          const days = t.next ? daysUntil(t.next.dueDate) : null;
          return (
            <li key={t.id} className="flex items-center gap-3 p-3" data-testid="task-row">
              <div className="min-w-0 flex-1">
                <p className={t.next || startsLater(t) ? "truncate font-medium" : "text-muted-foreground truncate font-medium line-through"}>{t.title}</p>
                <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  {t.next && days !== null ? (
                    <UrgencyBadge urgency={urgencyOf(days, false)} daysLeft={days} dueDate={t.next.dueDate} />
                  ) : startsLater(t) ? (
                    <span>Starts {formatIsoDate(t.startDate)}</span>
                  ) : (
                    <span>Done</span>
                  )}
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
              {t.next && (
                <Button size="sm" variant="outline" className="h-9" onClick={() => done(t)}>
                  <Check />
                  Done
                </Button>
              )}
              <Button variant="ghost" size="icon" className="size-9" onClick={() => (setEditing(t), setOpen(true))} aria-label={`Edit ${t.title}`}>
                <Pencil />
              </Button>
              <Button variant="ghost" size="icon" className="text-destructive size-9" onClick={() => remove(t)} aria-label={`Delete ${t.title}`}>
                <Trash2 />
              </Button>
            </li>
          );
        })}
      </ul>

      <TaskDialog open={open} onOpenChange={setOpen} task={editing} key={editing?.id ?? "new"} />
    </div>
  );
}
