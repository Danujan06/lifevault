"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { selectClass } from "@/components/form-bits";
import { api } from "@/lib/api";
import { formatMoney, todayIso } from "@/lib/format";
import { PAID_PERIODS, paidForOthersInPeriod, paidInPeriod, type PaidPeriod } from "@/lib/paid-period";
import { cn } from "@/lib/utils";
import type { SpendingSummary } from "@/server/spending";
import { payKeys } from "./api";

/** Payments, next to what's due: how much you've already paid this month (or another period). */
export function PaidSummary() {
  const today = todayIso();
  const [period, setPeriod] = useState<PaidPeriod>("month");
  // Under payKeys.all, so recording or undoing a payment refreshes it with everything else.
  const { data, isLoading, error } = useQuery({ queryKey: [...payKeys.all, "paid"], queryFn: () => api<SpendingSummary & { mainCurrency: string }>("/api/spending") });
  if (isLoading || error || !data) return null;

  const paid = paidInPeriod(data.months, period, today);
  const forOthers = paidForOthersInPeriod(data.months, period, today);
  const label = PAID_PERIODS.find((p) => p.id === period)!.label;

  return (
    <section className="bg-card rounded-xl border p-4" data-testid="paid-summary" aria-label={`Paid ${label.toLowerCase()}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Paid</p>
        <select
          aria-label="Period"
          value={period}
          onChange={(e) => setPeriod(e.target.value as PaidPeriod)}
          className={cn(selectClass, "h-8 w-auto py-0 text-xs")}
        >
          {PAID_PERIODS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-1 text-lg font-semibold tabular-nums" data-testid="paid-total">
        {paid.length ? paid.map((t) => formatMoney(t.amount, t.currency)).join(" + ") : formatMoney(0, data.mainCurrency)}
      </p>
      {forOthers.length > 0 && (
        <p className="text-muted-foreground text-xs" data-testid="paid-for-others">
          Plus {forOthers.map((t) => formatMoney(t.amount, t.currency)).join(" + ")} paid for others (not counted)
        </p>
      )}
      <p className="text-muted-foreground mt-1 text-sm">
        {paid.length ? "Payments you recorded, by the day you paid." : `Nothing recorded ${label.toLowerCase()}.`}{" "}
        <Link href="/spending" className="text-foreground underline underline-offset-4">
          Spending
        </Link>
      </p>
    </section>
  );
}
