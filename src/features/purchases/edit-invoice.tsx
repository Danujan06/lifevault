"use client";

import { ArrowLeft } from "@/components/icons";
import Link from "next/link";
import { useInvoice } from "./api";
import { InvoiceForm } from "./invoice-form";

export function EditInvoice({ id }: { id: string }) {
  const { data, isLoading, error } = useInvoice(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/purchases/${id}`} className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Back
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Edit purchase</h1>
      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
      {error && <p className="text-destructive text-sm">Couldn&apos;t load this purchase.</p>}
      {data && (
        <>
          <InvoiceForm invoice={data.invoice} />
          <p className="text-muted-foreground text-xs">Removing an item also removes its warranty card. Reminders already marked done stay in the history.</p>
        </>
      )}
    </div>
  );
}
