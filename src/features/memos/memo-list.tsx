"use client";

import { AlarmClock, Lock, Paperclip, Pin, Plus, Search, StickyNote } from "@/components/icons";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatIsoDate, todayIso } from "@/lib/format";
import { normalise, matchesText } from "@/lib/text";
import { cn } from "@/lib/utils";
import { useMemos } from "./api";

export function MemoList() {
  const { data, isLoading, error } = useMemos();
  const [q, setQ] = useState("");
  const today = todayIso();
  const shown = useMemo(() => {
    const needle = normalise(q.trim());
    return (data ?? []).filter((m) => matchesText(needle, [m.title, m.body, ...m.tags]));
  }, [data, q]);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Memos</h1>
          <p className="text-muted-foreground mt-1 text-sm">Anything else worth remembering, with an optional date.</p>
        </div>
        <Button asChild>
          <Link href="/memos/new">
            <Plus />
            Add
          </Link>
        </Button>
      </div>

      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles, text, tags" aria-label="Search memos" className="h-11 pl-9 md:h-9" />
      </div>

      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
      {error && <p className="text-destructive text-sm">Couldn&apos;t load memos. Try again.</p>}
      {data && data.length === 0 && (
        <div className="rounded-xl border border-dashed px-6 py-12 text-center">
          <StickyNote className="text-primary mx-auto mb-3 size-8" />
          <p className="font-medium">No memos yet</p>
          <p className="text-muted-foreground mt-1 text-sm">Phone numbers, measurements, service history, a one-off reminder.</p>
          <Button asChild className="mt-4">
            <Link href="/memos/new">
              <Plus />
              Write a memo
            </Link>
          </Button>
        </div>
      )}
      {data && data.length > 0 && shown.length === 0 && <p className="text-muted-foreground text-sm">Nothing matches.</p>}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((m) => {
          const pending = m.remindOn && m.reminder?.status === "OPEN";
          return (
            <li key={m.id}>
              <Link href={`/memos/${m.id}`} className="bg-card hover:border-primary/40 flex h-full flex-col gap-1 rounded-xl border p-4 transition-colors" data-testid="memo-card">
                <p className="flex items-center gap-1.5 font-medium">
                  <span className="truncate">{m.title}</span>
                  {m.pinned && <Pin className="text-muted-foreground size-3 shrink-0" aria-label="Pinned" />}
                </p>
                {m.body && <p className="text-muted-foreground line-clamp-3 text-sm whitespace-pre-wrap">{m.body}</p>}
                <div className="text-muted-foreground mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs">
                  {m.remindOn && (
                    <span className={cn("flex items-center gap-1", pending && m.remindOn <= today && "text-destructive")}>
                      <AlarmClock className="size-3" />
                      {formatIsoDate(m.remindOn)}
                      {m.reminder?.status === "DONE" && " · done"}
                    </span>
                  )}
                  {m.hasSecureBody && (
                    <span className="flex items-center gap-1">
                      <Lock className="size-3" /> Secure
                    </span>
                  )}
                  {m.attachmentCount > 0 && (
                    <span className="flex items-center gap-0.5">
                      <Paperclip className="size-3" />
                      {m.attachmentCount}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
