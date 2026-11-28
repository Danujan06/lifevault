"use client";

import { ChevronLeft, ChevronRight, Plus } from "@/components/icons";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatIsoDate, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";
import { addDays, daysInMonth, parseIso, shiftMonth, toIso } from "@/server/reminders/dates";
import { TaskDialog } from "@/features/tasks/task-dialog";
import { useDueRange, type TimelineItem } from "./api";
import { DueRow } from "./due-row";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Monday-first grid covering the whole month. */
function gridFor(year: number, month: number) {
  const first = toIso({ y: year, m: month, d: 1 });
  const dow = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // 0 = Monday
  const start = addDays(first, -dow);
  const cells = Math.ceil((dow + daysInMonth(year, month)) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => addDays(start, i));
}

function dotClass(i: TimelineItem) {
  if (i.status === "DONE" || i.status === "SKIPPED") return "bg-success";
  if (i.urgency === "overdue") return "bg-destructive";
  if (i.urgency === "soon3") return "bg-warning";
  return "bg-primary";
}

export function CalendarView() {
  const today = todayIso();
  const t = parseIso(today);
  const [ym, setYm] = useState({ y: t.y, m: t.m });
  const [selected, setSelected] = useState<string>(today);
  const [adding, setAdding] = useState(false);
  const days = useMemo(() => gridFor(ym.y, ym.m), [ym]);
  const { data, isLoading } = useDueRange(days[0], days[days.length - 1]);

  const byDay = useMemo(() => {
    const map = new Map<string, TimelineItem[]>();
    for (const i of data ?? []) map.set(i.dueDate, [...(map.get(i.dueDate) ?? []), i]);
    return map;
  }, [data]);

  const move = (k: number) => {
    const n = shiftMonth(ym.y, ym.m, k);
    setYm(n);
    setSelected(toIso({ y: n.y, m: n.m, d: 1 }));
  };
  const selectedItems = byDay.get(selected) ?? [];
  const monthOpen = (data ?? []).filter((i) => i.dueDate.slice(0, 7) === toIso({ ...ym, d: 1 }).slice(0, 7) && i.status === "OPEN").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {MONTHS[ym.m - 1]} {ym.y}
          </h1>
          <p className="text-muted-foreground text-sm">{isLoading ? "Loading…" : `${monthOpen} open this month`}</p>
        </div>
        <div className="flex gap-1">
          <Button variant="outline" size="icon" className="size-11 md:size-9" onClick={() => move(-1)} aria-label="Previous month">
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            className="h-11 md:h-9"
            onClick={() => {
              setYm({ y: t.y, m: t.m });
              setSelected(today);
            }}
          >
            Today
          </Button>
          <Button variant="outline" size="icon" className="size-11 md:size-9" onClick={() => move(1)} aria-label="Next month">
            <ChevronRight />
          </Button>
        </div>
      </div>

      <div className="bg-card overflow-hidden rounded-xl border" role="grid" aria-label={`${MONTHS[ym.m - 1]} ${ym.y}`}>
        <div className="grid grid-cols-7 border-b" role="row">
          {WEEKDAYS.map((d) => (
            <div key={d} role="columnheader" className="text-muted-foreground py-2 text-center text-xs font-medium">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((iso) => {
            const items = byDay.get(iso) ?? [];
            const inMonth = iso.slice(0, 7) === toIso({ ...ym, d: 1 }).slice(0, 7);
            const isToday = iso === today;
            const isSelected = iso === selected;
            return (
              <button
                key={iso}
                type="button"
                role="gridcell"
                aria-selected={isSelected}
                aria-label={`${formatIsoDate(iso)}${items.length ? `, ${items.length} item${items.length > 1 ? "s" : ""}` : ""}`}
                onClick={() => setSelected(iso)}
                className={cn(
                  "flex min-h-14 flex-col items-stretch gap-1 border-r border-b p-1 text-left last:border-r-0 md:min-h-24 md:p-1.5 [&:nth-child(7n)]:border-r-0",
                  !inMonth && "bg-muted/40 text-muted-foreground",
                  isSelected && "bg-primary/10",
                )}
                data-testid="calendar-day"
              >
                <span
                  className={cn(
                    "flex size-6 items-center justify-center self-center rounded-full text-xs md:self-start",
                    isToday && "bg-primary text-primary-foreground font-semibold",
                  )}
                >
                  {Number(iso.slice(8))}
                </span>
                {/* Phones: dots. Desktop: up to two titles. */}
                <span className="flex flex-wrap justify-center gap-0.5 md:hidden">
                  {items.slice(0, 4).map((i) => (
                    <span key={i.id} className={cn("size-1.5 rounded-full", dotClass(i))} />
                  ))}
                </span>
                <span className="hidden space-y-0.5 md:block">
                  {items.slice(0, 2).map((i) => (
                    <span key={i.id} className={cn("flex items-center gap-1 truncate text-[11px]", i.status !== "OPEN" && "text-muted-foreground line-through")}>
                      <span className={cn("size-1.5 shrink-0 rounded-full", dotClass(i))} />
                      <span className="truncate">{i.title}</span>
                    </span>
                  ))}
                  {items.length > 2 && <span className="text-muted-foreground block text-[11px]">+{items.length - 2} more</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <section aria-labelledby="day-heading">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 id="day-heading" className="text-sm font-medium">
            {formatIsoDate(selected)}
          </h2>
          <Button variant="outline" size="sm" className="h-9" onClick={() => setAdding(true)}>
            <Plus />
            Add to-do
          </Button>
        </div>
        {selectedItems.length ? (
          <ul className="divide-y">
            {selectedItems.map((i) => (
              <DueRow key={i.id} item={i} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">Nothing due on this day.</p>
        )}
      </section>
      <TaskDialog open={adding} onOpenChange={setAdding} defaultDate={selected} key={selected} />
    </div>
  );
}
