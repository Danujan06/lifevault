"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlarmClock, ArrowLeft, Check, Eye, EyeOff, Pencil, Pin, Trash2 } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { formatIsoDate, todayIso } from "@/lib/format";
import { dueAction } from "@/features/payments/api";
import { errorMessage } from "@/features/vault/api";
import { AttachmentGrid } from "@/features/vault/attachments";
import { memoKeys, useMemoDetail } from "./api";

export function MemoDetail({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data, isLoading, error } = useMemoDetail(id);

  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (error || !data) {
    return (
      <div className="space-y-3">
        <p className="text-destructive text-sm">This memo doesn&apos;t exist or couldn&apos;t be loaded.</p>
        <Button asChild variant="outline">
          <Link href="/memos">Back to Memos</Link>
        </Button>
      </div>
    );
  }
  const { memo, attachments } = data;
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: memoKeys.all }), qc.invalidateQueries({ queryKey: ["payments"] })]);

  async function remove() {
    if (!confirm(`Delete "${memo.title}" and its files? Files go to your Drive trash for 30 days.`)) return;
    try {
      await api(`/api/memos/${id}`, { method: "DELETE" });
      await refresh();
      toast.success("Deleted");
      router.push("/memos");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function act(body: Parameters<typeof dueAction>[1], message: string) {
    if (!memo.reminder) return;
    try {
      await dueAction(memo.reminder.id, body);
      await refresh();
      toast.success(message);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const r = memo.reminder;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/memos" className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Memos
      </Link>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight break-words">
            {memo.title}
            {memo.pinned && <Pin className="text-muted-foreground size-4 shrink-0" aria-label="Pinned" />}
          </h1>
          <p className="text-muted-foreground text-sm">Updated {formatIsoDate(memo.updatedAt.slice(0, 10))}</p>
        </div>
        <div className="flex gap-1">
          <Button asChild variant="outline" size="icon" className="size-11 md:size-9" aria-label="Edit">
            <Link href={`/memos/${id}/edit`}>
              <Pencil />
            </Link>
          </Button>
          <Button variant="outline" size="icon" className="text-destructive size-11 md:size-9" onClick={remove} aria-label="Delete">
            <Trash2 />
          </Button>
        </div>
      </div>

      {memo.remindOn && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 text-sm">
            <AlarmClock className="text-primary size-5" />
            <span className="flex-1" data-testid="memo-reminder">
              Reminder {formatIsoDate(memo.remindOn)}
              {r?.status === "DONE" && " · done"}
              {r?.status === "SKIPPED" && " · skipped"}
              {r?.status === "OPEN" && r.snoozedUntil > todayIso() && ` · snoozed until ${formatIsoDate(r.snoozedUntil)}`}
            </span>
            {r?.status === "OPEN" && (
              <Button variant="outline" onClick={() => act({ action: "done" }, "Marked done")}>
                <Check />
                Done
              </Button>
            )}
            {r && r.status !== "OPEN" && (
              <Button variant="ghost" onClick={() => act({ action: "reopen" }, "Reminder reopened")}>
                Undo
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="space-y-3 text-sm">
          {memo.body ? <p className="whitespace-pre-wrap">{memo.body}</p> : <p className="text-muted-foreground">No text.</p>}
          {memo.hasSecureBody && <SecureText memoId={id} />}
          {memo.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {memo.tags.map((t) => (
                <Badge key={t} variant="secondary">
                  {t}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Files</CardTitle>
        </CardHeader>
        <CardContent>
          <AttachmentGrid ownerId={id} ownerType="memo" attachments={attachments} />
        </CardContent>
      </Card>
    </div>
  );
}

function SecureText({ memoId }: { memoId: string }) {
  const [value, setValue] = useState<string | null>(null);
  return (
    <div className="bg-muted/50 rounded-lg p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs font-medium">Secure text</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            if (value !== null) return setValue(null);
            try {
              const res = await api<{ value: string }>(`/api/memos/${memoId}/secure-body`, { method: "POST", body: { purpose: "reveal" } });
              setValue(res.value);
            } catch (err) {
              toast.error(errorMessage(err));
            }
          }}
        >
          {value !== null ? <EyeOff /> : <Eye />}
          {value !== null ? "Hide" : "Show"}
        </Button>
      </div>
      {value !== null && <p className="mt-1 whitespace-pre-wrap">{value}</p>}
    </div>
  );
}
