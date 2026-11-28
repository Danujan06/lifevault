"use client";

import { ArrowLeft } from "@/components/icons";
import Link from "next/link";
import { useObligation } from "./api";
import { ObligationForm } from "./obligation-form";

export function EditObligation({ id }: { id: string }) {
  const { data, isLoading, error } = useObligation(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/payments/${id}`} className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Back
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Edit</h1>
      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
      {error && <p className="text-destructive text-sm">Couldn&apos;t load this payment.</p>}
      {data && (
        <>
          <ObligationForm obligation={data.obligation} />
          <p className="text-muted-foreground text-xs">Changes apply to upcoming items. Payments already recorded stay as they are.</p>
        </>
      )}
    </div>
  );
}
