"use client";

import { ArrowLeft } from "@/components/icons";
import Link from "next/link";
import { useMemoDetail } from "./api";
import { MemoForm } from "./memo-form";

export function EditMemo({ id }: { id: string }) {
  const { data, isLoading, error } = useMemoDetail(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/memos/${id}`} className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Back
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Edit memo</h1>
      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
      {error && <p className="text-destructive text-sm">Couldn&apos;t load this memo.</p>}
      {data && <MemoForm memo={data.memo} />}
    </div>
  );
}
