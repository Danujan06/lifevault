"use client";

import Link from "next/link";
import { useAttention } from "./api";
import { DueRow } from "./due-row";

/** Home: overdue and due within 14 days, most urgent first. */
export function AttentionList() {
  const { data, isLoading, error } = useAttention();
  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (error) return <p className="text-destructive text-sm">Couldn&apos;t load what&apos;s due.</p>;
  if (!data?.length) {
    return (
      <p className="text-muted-foreground text-sm">
        Nothing due in the next 14 days.{" "}
        <Link href="/payments/new" className="text-primary underline underline-offset-4">
          Add a bill, loan or card
        </Link>{" "}
        to see it here.
      </p>
    );
  }
  const overdue = data.filter((d) => d.urgency === "overdue").length;
  return (
    <div>
      {overdue > 0 && (
        <p className="text-destructive mb-1 text-sm font-medium">
          {overdue} overdue
        </p>
      )}
      <ul className="divide-y" data-testid="attention-list">
        {data.map((d) => (
          <DueRow key={d.id} item={d} />
        ))}
      </ul>
    </div>
  );
}
