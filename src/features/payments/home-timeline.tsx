"use client";

import Link from "next/link";
import { ExpiringRow, useExpiring } from "@/features/vault/expiring-soon";
import { useAttention } from "./api";
import { DueRow } from "./due-row";

/** Home, first card: overdue and due today, each with its one-tap action. */
export function TodayList() {
  const { data, isLoading, error } = useAttention();
  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (error) return <p className="text-destructive text-sm">Couldn&apos;t load what&apos;s due.</p>;
  const today = (data ?? []).filter((d) => d.daysLeft <= 0);
  if (!today.length) return <p className="text-muted-foreground text-sm">Nothing due today.</p>;
  const overdue = today.filter((d) => d.urgency === "overdue").length;
  return (
    <div>
      {overdue > 0 && <p className="text-destructive mb-1 text-sm font-medium">{overdue} overdue</p>}
      <ul className="divide-y" data-testid="today-list">
        {today.map((d) => (
          <DueRow key={d.id} item={d} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Home, second card: one timeline of what's coming. Bills, to-dos and reminders in the next
 * 14 days, plus documents and warranties that end within 60 days (those within 14 days are
 * already on the timeline as their own item, so they aren't listed twice).
 */
export function ComingUpList() {
  const attention = useAttention();
  const expiring = useExpiring(60);
  if (attention.isLoading || expiring.isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (attention.error) return <p className="text-destructive text-sm">Couldn&apos;t load what&apos;s coming up.</p>;

  type Row = { key: string; days: number; node: React.ReactNode };
  const rows: Row[] = [
    ...(attention.data ?? []).filter((d) => d.daysLeft > 0).map((d) => ({ key: d.id, days: d.daysLeft, node: <DueRow key={d.id} item={d} /> })),
    ...expiring.entries.filter((e) => e.days > 14).map((e) => ({ key: e.key, days: e.days, node: <ExpiringRow key={e.key} e={e} /> })),
  ].sort((a, b) => a.days - b.days);

  if (!rows.length) {
    return (
      <p className="text-muted-foreground text-sm">
        Nothing coming up.{" "}
        <Link href="/payments/new" className="text-primary underline underline-offset-4">
          Add a bill, loan or card
        </Link>{" "}
        or a document with an expiry date to see it here.
      </p>
    );
  }
  return (
    <ul className="divide-y" data-testid="attention-list">
      {rows.map((r) => r.node)}
    </ul>
  );
}
