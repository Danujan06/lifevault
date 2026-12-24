"use client";

import { ArrowLeft } from "@/components/icons";
import Link from "next/link";
import { useVaultRecord } from "./api";
import { RecordForm } from "./record-form";

export function EditRecord({ id }: { id: string }) {
  const { data, isLoading, error } = useVaultRecord(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/vault/${id}`} className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Back
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Edit</h1>
      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
      {error && <p className="text-destructive text-sm">Couldn&apos;t load this record.</p>}
      {data && (
        <>
          <RecordForm mode="edit" record={data.record} />
          <p className="text-muted-foreground text-xs">Secure numbers and files are changed on the record page. For a number, open its ⋯ menu and choose Edit label or value.</p>
        </>
      )}
    </div>
  );
}
