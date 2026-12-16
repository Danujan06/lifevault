"use client";

import { useQuery } from "@tanstack/react-query";
import { ShoppingBag } from "@/components/icons";
import { useState } from "react";
import { api } from "@/lib/api";
import { formatIsoDate, formatMoney } from "@/lib/format";
import { fxColumnLabel, type FxColumn } from "@/lib/fx";
import { OBLIGATION_META } from "@/lib/payment-meta";
import { cn } from "@/lib/utils";
import type { SpendCategory, SpendingSummary } from "@/server/spending";

type Data = SpendingSummary & { mainCurrency: string; fx: { column: FxColumn; date: string } | null };

const CATEGORY_LABEL = (c: SpendCategory) => (c === "PURCHASE" ? "Purchases" : OBLIGATION_META[c].label);
const CATEGORY_ICON = (c: SpendCategory) => (c === "PURCHASE" ? ShoppingBag : OBLIGATION_META[c].icon);

/** Months the average and total cover. */
const WINDOW = 3;

/** "2026-10" plus n months, as YYYY-MM. */
const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

const monthName = (ym: string, style: "short" | "long" = "short") =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: style, year: style === "long" ? "numeric" : undefined, timeZone: "UTC" });

/** Compact axis/tooltip money: 48.5K, 1.2M. */
const compact = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

/**
 * Spending: what went out each month (recorded payments + purchases). One series, so one hue
 * (the app's primary) and no legend; the selected month is broken down by category below.
 */
export function SpendingView() {
  const { data, isLoading, error } = useQuery({ queryKey: ["spending"], queryFn: () => api<Data>("/api/spending") });
  const [currencyPick, setCurrency] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (error || !data) return <p className="text-destructive text-sm">Couldn&apos;t load spending.</p>;
  if (!data.currencies.length) {
    return (
      <div className="rounded-xl border border-dashed px-6 py-12 text-center">
        <p className="font-medium">Nothing spent yet</p>
        <p className="text-muted-foreground mt-1 text-sm">Record a payment with Pay, or add a purchase with its total, and it shows up here.</p>
      </div>
    );
  }

  const currency = currencyPick ?? (data.currencies.includes(data.mainCurrency) ? data.mainCurrency : data.currencies[0]);
  // Months before the first record aren't "nothing spent", just not tracked yet: leave them out.
  const months = data.months.filter((m) => !data.since || m.month >= data.since);
  const values = months.map((m) => m.totals[currency] ?? 0);
  // Average and total use the last WINDOW full months (the current one is still filling up), and
  // only once there are that many: fewer months say too little to be a fair average.
  const fullMonths = months.slice(0, -1);
  const windowMonths = fullMonths.length >= WINDOW ? fullMonths.slice(-WINDOW) : null;
  const windowTotal = windowMonths ? windowMonths.reduce((a, m) => a + (m.totals[currency] ?? 0), 0) : 0;
  const avg = windowMonths ? windowTotal / WINDOW : null;
  const sinceStart = values.reduce((a, b) => a + b, 0);
  const windowLabel = windowMonths ? `${monthName(windowMonths[0].month)}–${monthName(windowMonths[WINDOW - 1].month)}` : "";
  const max = Math.max(...values, 1);
  const current = months[months.length - 1];
  const sel = months.find((m) => m.month === selected) ?? current;
  const selTotal = sel.totals[currency] ?? 0;
  const prev = months[months.indexOf(sel) - 1];
  const prevTotal = prev ? (prev.totals[currency] ?? 0) : null;
  const cats = Object.entries(sel.byCategory[currency] ?? {})
    .map(([c, v]) => ({ c: c as SpendCategory, v: v ?? 0 }))
    .sort((a, b) => b.v - a.v);
  const catMax = Math.max(...cats.map((x) => x.v), 1);
  const converted = Object.entries(sel.converted ?? {}).filter(([, v]) => v > 0);
  const forOthers = Object.entries(sel.forOthers ?? {}).filter(([, v]) => v > 0);

  return (
    <div className="space-y-6">
      {data.currencies.length > 1 && (
        <div role="radiogroup" aria-label="Currency" className="flex flex-wrap gap-2">
          {data.currencies.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={c === currency}
              onClick={() => setCurrency(c)}
              className={cn("h-9 rounded-lg border px-3 text-sm font-medium", c === currency ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground")}
            >
              {c}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="bg-card rounded-xl border p-4">
          <p className="text-muted-foreground text-xs">{monthName(sel.month, "long")}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums" data-testid="spend-month-total">
            {formatMoney(selTotal, currency)}
          </p>
          {prevTotal !== null && (
            <p className="text-muted-foreground mt-1 text-xs">
              {prevTotal === 0 ? "Nothing the month before" : `${selTotal >= prevTotal ? "+" : "−"}${formatMoney(Math.abs(selTotal - prevTotal), currency)} vs ${monthName(prev!.month)}`}
            </p>
          )}
        </div>
        <div className="bg-card rounded-xl border p-4" data-testid="spend-average">
          <p className="text-muted-foreground text-xs">Monthly average</p>
          {avg === null ? (
            <p className="text-muted-foreground mt-1 text-sm">
              Shows once you have {WINDOW} full months recorded{months[0] ? ` (from ${monthName(addMonths(months[0].month, WINDOW), "long")})` : ""}.
            </p>
          ) : (
            <>
              <p className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(Math.round(avg), currency)}</p>
              <p className="text-muted-foreground mt-1 text-xs">
                Last {WINDOW} full months ({windowLabel})
              </p>
            </>
          )}
        </div>
        <div className="bg-card col-span-2 rounded-xl border p-4 sm:col-span-1" data-testid="spend-total">
          <p className="text-muted-foreground text-xs">
            {windowMonths ? `Last ${WINDOW} full months (${windowLabel})` : `Since you started (${monthName(months[0].month, "long")})`}
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(windowMonths ? windowTotal : sinceStart, currency)}</p>
        </div>
      </div>

      <section aria-labelledby="by-month" className="bg-card rounded-xl border p-4">
        <h2 id="by-month" className="text-sm font-medium">
          By month <span className="text-muted-foreground font-normal">· tap a month for its breakdown</span>
        </h2>
        <div className="relative mt-4 h-48">
          {/* Recessive guide lines at the top value and halfway. */}
          <div className="text-muted-foreground pointer-events-none absolute inset-0 flex flex-col justify-between text-[10px]">
            <div className="border-border/60 border-t border-dashed pt-0.5">{compact(max)}</div>
            <div className="border-border/60 border-t border-dashed pt-0.5">{compact(max / 2)}</div>
            <div className="border-border border-t" />
          </div>
          <div className="absolute inset-0 flex items-end gap-[2px] pl-8" data-testid="spend-chart">
            {months.map((m, i) => {
              const v = values[i];
              const active = m.month === sel.month;
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() => setSelected(m.month)}
                  aria-pressed={active}
                  aria-label={`${monthName(m.month, "long")}: ${formatMoney(v, currency)}`}
                  title={`${monthName(m.month, "long")}: ${formatMoney(v, currency)}`}
                  className="group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-t-[4px] hover:bg-muted/50"
                >
                  <span
                    className={cn("block w-full max-w-8 rounded-t-[4px]", active ? "bg-primary" : "bg-primary/45 group-hover:bg-primary/70")}
                    style={{ height: v ? `max(${(v / max) * 100}%, 2px)` : 0 }}
                  />
                </button>
              );
            })}
          </div>
        </div>
        <div className="text-muted-foreground mt-1 flex gap-[2px] pl-8 text-[10px]">
          {months.map((m, i) => (
            <span key={m.month} className={cn("min-w-0 flex-1 truncate text-center", i % 2 === 1 && "max-sm:invisible", m.month === sel.month && "text-foreground font-medium")}>
              {monthName(m.month)}
            </span>
          ))}
        </div>
      </section>

      <section aria-labelledby="by-category" className="bg-card rounded-xl border p-4">
        <h2 id="by-category" className="text-sm font-medium">
          {monthName(sel.month, "long")} by category
        </h2>
        {cats.length === 0 ? (
          <p className="text-muted-foreground mt-3 text-sm">Nothing recorded this month.</p>
        ) : (
          <ul className="mt-3 space-y-3" data-testid="spend-categories">
            {cats.map(({ c, v }) => {
              const Icon = CATEGORY_ICON(c);
              return (
                <li key={c} className="space-y-1">
                  <div className="flex items-center gap-2 text-sm">
                    <Icon className="text-primary size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{CATEGORY_LABEL(c)}</span>
                    <span className="tabular-nums">{formatMoney(v, currency)}</span>
                    <span className="text-muted-foreground w-10 text-right text-xs tabular-nums">{Math.round((v / selTotal) * 100)}%</span>
                  </div>
                  <div className="bg-muted h-2 overflow-hidden rounded-full">
                    <div className="bg-primary h-full rounded-full" style={{ width: `${(v / catMax) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {((converted.length > 0 && currency === "LKR") || forOthers.length > 0) && (
        <ul className="text-muted-foreground space-y-1 text-xs" data-testid="spend-notes">
          {converted.length > 0 && data.fx && currency === "LKR" && (
            <li>
              {monthName(sel.month, "long")} includes {converted.map(([c, v]) => formatMoney(v, c)).join(" + ")}, converted to LKR at Sampath Bank&apos;s {fxColumnLabel(data.fx.column)} rate of the day.
            </li>
          )}
          {forOthers.length > 0 && (
            <li data-testid="spend-for-others">
              Leaves out {forOthers.map(([c, v]) => formatMoney(v, c)).join(" + ")} you paid for others in {monthName(sel.month, "long")}.
            </li>
          )}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">
        Counts payments you recorded (by the day you paid) and purchases (by purchase date), but not payments you make for someone else.{" "}
        {data.fx
          ? `Other currencies are converted to LKR at Sampath Bank's ${fxColumnLabel(data.fx.column)} rate (latest ${formatIsoDate(data.fx.date)}; see Settings).`
          : "Amounts in other currencies aren't converted."}
      </p>
    </div>
  );
}
