"use client";

import { CreditCard, Plus } from "@/components/icons";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { describeSchedule, OBLIGATION_META, urgencyOf } from "@/lib/payment-meta";
import { daysUntil } from "@/lib/format";
import { LkrHint } from "@/features/fx/api";
import { useObligations, type ObligationDTO } from "./api";
import { UrgencyBadge } from "./urgency-badge";
import { PaidSummary } from "./paid-summary";
import { WeekDueSummary } from "./week-due";

export function ObligationList() {
  const { data, isLoading, error } = useObligations();
  const active = (data ?? []).filter((o) => o.status === "ACTIVE");
  const inactive = (data ?? []).filter((o) => o.status !== "ACTIVE");

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Payments</h1>
          <p className="text-muted-foreground mt-1 text-sm">Bills, loans, cards, subscriptions and renewals.</p>
        </div>
        <Button asChild>
          <Link href="/payments/new">
            <Plus />
            Add
          </Link>
        </Button>
      </div>

      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
      {error && <p className="text-destructive text-sm">Couldn&apos;t load payments. Try again.</p>}

      {data && data.length === 0 && (
        <div className="rounded-xl border border-dashed px-6 py-12 text-center">
          <CreditCard className="text-primary mx-auto mb-3 size-8" />
          <p className="font-medium">Add your first payment</p>
          <p className="text-muted-foreground mt-1 text-sm">Start with something you&apos;ve missed before: a card bill, an insurance premium, a loan installment.</p>
          <Button asChild className="mt-4">
            <Link href="/payments/new">
              <Plus />
              Add a payment
            </Link>
          </Button>
        </div>
      )}

      {active.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <WeekDueSummary />
          <PaidSummary />
        </div>
      )}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {active.map((o) => (
          <ObligationCard key={o.id} o={o} />
        ))}
      </ul>
      {inactive.length > 0 && (
        <>
          <h2 className="text-muted-foreground pt-2 text-sm font-medium">Paused or ended</h2>
          <ul className="grid grid-cols-1 gap-3 opacity-80 sm:grid-cols-2">
            {inactive.map((o) => (
              <ObligationCard key={o.id} o={o} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function installmentProgress(o: ObligationDTO) {
  if (!o.totalInstallments) return null;
  const pct = Math.min(100, Math.round((o.paidCount / o.totalInstallments) * 100));
  return { paid: o.paidCount, total: o.totalInstallments, pct };
}

function ObligationCard({ o }: { o: ObligationDTO }) {
  const meta = OBLIGATION_META[o.type];
  const Icon = meta.icon;
  const progress = installmentProgress(o);
  const days = o.next ? daysUntil(o.next.dueDate) : null;
  return (
    <li>
      <Link href={`/payments/${o.id}`} className="bg-card hover:border-primary/40 flex h-full gap-3 rounded-xl border p-4 transition-colors" data-testid="obligation-card">
        <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
          <Icon className="size-5" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate font-medium">
              {o.title}
              {o.cardLast4 && <span className="text-muted-foreground font-mono text-sm"> ••{o.cardLast4}</span>}
            </p>
            {o.amount && !o.amountVaries && (
              <span className="flex shrink-0 flex-col items-end text-sm font-medium">
                {formatMoney(Number(o.amount), o.currency)}
                <LkrHint amount={Number(o.amount)} currency={o.currency} />
              </span>
            )}
          </div>
          <p className="text-muted-foreground truncate text-sm">{describeSchedule(o)}</p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {o.status !== "ACTIVE" && <Badge variant="secondary">{o.status === "PAUSED" ? "Paused" : "Ended"}</Badge>}
            {o.status === "ACTIVE" && o.next && days !== null && <UrgencyBadge urgency={urgencyOf(days, o.next.lowUrgency)} daysLeft={days} dueDate={o.next.dueDate} />}
            {o.status === "ACTIVE" && !o.next && <span className="text-muted-foreground text-xs">Nothing due</span>}
            {o.autoDebit && <span className="text-muted-foreground text-xs">Auto-debit</span>}
            {o.forOther && (
              <Badge variant="outline" data-testid="for-other-badge">
                For {o.forWhom || "someone else"}
              </Badge>
            )}
          </div>
          {progress && (
            <div className="pt-2">
              <div className="bg-muted h-1.5 overflow-hidden rounded-full" role="progressbar" aria-valuenow={progress.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Installments paid">
                <div className="bg-primary h-full" style={{ width: `${progress.pct}%` }} />
              </div>
              <p className="text-muted-foreground mt-1 text-xs">
                {progress.paid} of {progress.total} paid
              </p>
            </div>
          )}
        </div>
      </Link>
    </li>
  );
}
