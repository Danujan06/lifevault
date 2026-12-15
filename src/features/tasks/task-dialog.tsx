"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FieldError, RequiredLegend, RequiredMark, selectClass } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiRequestError } from "@/lib/api";
import { useFormDraft } from "@/lib/use-form-draft";
import { todayIso } from "@/lib/format";
import { errorMessage, withConfirmation } from "@/features/vault/api";
import { useWarningConfirm } from "@/features/vault/dialogs";
import { REMIND_CHOICES, REPEAT_LABEL, taskKeys, type TaskDTO } from "./api";

const checkClass = "accent-primary size-4";

/** Add or edit a to-do. Used from the calendar (with the tapped day), the To-dos page and a due item. */
export function TaskDialog({
  open,
  onOpenChange,
  task,
  defaultDate,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: TaskDTO | null;
  defaultDate?: string;
  onSaved?: (t: TaskDTO) => void;
}) {
  const qc = useQueryClient();
  const { confirm, element: confirmDialog } = useWarningConfirm();
  // Kept if the app locks while this is open; shown again next time you open it for the same to-do or day.
  const { attach: attachDraft, clear: clearDraft } = useFormDraft(`task:${task?.id ?? `new:${defaultDate ?? ""}`}`);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // Daily to-dos only remind on the day, so the "days before" choices are hidden for them.
  const [repeat, setRepeat] = useState<string>(task?.repeat ?? "NONE");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (k: string) => String(f.get(k) ?? "").trim();
    const body = {
      title: str("title"),
      startDate: str("startDate"),
      repeat,
      reminderOffsets: repeat === "DAILY" ? [0] : REMIND_CHOICES.filter((c) => f.get(`remind-${c.days}`) === "on").map((c) => c.days),
      notes: String(f.get("notes") ?? ""),
      time: str("time"),
    };
    const found: Record<string, string> = {};
    if (!body.title) found.title = "Enter what to do";
    if (!body.startDate) found.startDate = "Pick a date";
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`task-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await withConfirmation(
        (ack) =>
          task
            ? api<{ task: TaskDTO }>(`/api/tasks/${task.id}`, { method: "PUT", body: { task: { ...body, acknowledgeWarnings: ack }, expectedUpdatedAt: task.updatedAt } })
            : api<{ task: TaskDTO }>("/api/tasks", { method: "POST", body: { ...body, acknowledgeWarnings: ack } }),
        confirm,
      );
      if (!res) return;
      await Promise.all([qc.invalidateQueries({ queryKey: taskKeys.all }), qc.invalidateQueries({ queryKey: ["payments"] })]);
      clearDraft();
      toast.success(task ? "To-do updated" : "To-do added");
      onOpenChange(false);
      onSaved?.(res.task);
    } catch (err) {
      const field = err instanceof ApiRequestError && typeof err.extra.field === "string" ? err.extra.field.replace(/^task\./, "") : null;
      if (field) setErrors({ [field]: errorMessage(err) });
      else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const offsets = task?.reminderOffsets ?? [0];
  return (
    <Dialog open={open} onOpenChange={(o) => (setErrors({}), o || clearDraft(), onOpenChange(o))}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form ref={attachDraft} onSubmit={submit} noValidate className="space-y-4" data-testid="task-form">
          <DialogHeader>
            <DialogTitle>{task ? "Edit to-do" : "New to-do"}</DialogTitle>
            <DialogDescription>Shows on Home, in the calendar and in the morning notification.</DialogDescription>
          </DialogHeader>
          <RequiredLegend />
          <div className="space-y-1">
            <Label htmlFor="task-title">
              What
              <RequiredMark />
            </Label>
            <Input
              id="task-title"
              name="title"
              maxLength={120}
              defaultValue={task?.title}
              placeholder="e.g. Pay school fees"
              aria-required="true"
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? "task-title-error" : undefined}
              className="h-11 md:h-9"
              autoFocus
            />
            <FieldError id="task-title-error" message={errors.title} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="task-startDate">
                {task && task.repeat !== "NONE" ? "Starts" : "Date"}
                <RequiredMark />
              </Label>
              <Input
                id="task-startDate"
                name="startDate"
                type="date"
                defaultValue={task?.startDate ?? defaultDate ?? todayIso()}
                aria-required="true"
                aria-invalid={errors.startDate ? true : undefined}
                className="h-11 md:h-9"
              />
              <FieldError id="task-startDate-error" message={errors.startDate} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="task-repeat">Repeat</Label>
              <select id="task-repeat" name="repeat" value={repeat} onChange={(e) => setRepeat(e.target.value)} className={selectClass}>
                {Object.entries(REPEAT_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="task-time">Time (optional)</Label>
            <Input id="task-time" name="time" type="time" defaultValue={task?.time ?? ""} className="h-11 md:h-9 sm:max-w-40" />
            <p className="text-muted-foreground text-xs">With a time, your subscribed calendar alerts you at that time. Without one, it&apos;s an all-day to-do.</p>
          </div>
          {repeat === "DAILY" ? (
            <p className="text-muted-foreground text-sm">Reminds you on each day (in the morning notification, and at the time above if set).</p>
          ) : (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Remind me</legend>
              <div className="flex flex-wrap gap-x-4">
                {REMIND_CHOICES.map((c) => (
                  <label key={c.days} className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" name={`remind-${c.days}`} defaultChecked={offsets.includes(c.days)} className={checkClass} /> {c.label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="space-y-1">
            <Label htmlFor="task-notes">Notes</Label>
            <Textarea id="task-notes" name="notes" rows={2} maxLength={2000} defaultValue={task?.notes} />
          </div>
          <DialogFooter>
            <Button type="submit" className="h-11" disabled={busy}>
              {busy ? "Saving…" : task ? "Save changes" : "Add to-do"}
            </Button>
          </DialogFooter>
        </form>
        {confirmDialog}
      </DialogContent>
    </Dialog>
  );
}
