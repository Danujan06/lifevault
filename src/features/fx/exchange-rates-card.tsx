"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Banknote, ExternalLink, RefreshCw } from "@/components/icons";
import { selectClass } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FxView } from "@/app/api/fx/route";
import { api } from "@/lib/api";
import { APP_TIMEZONE, formatIsoDate } from "@/lib/format";
import { FX_COLUMNS, fxColumnLabel, type FxColumn } from "@/lib/fx";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/features/vault/api";
import { payKeys } from "@/features/payments/api";
import { fxKey, useFx } from "./api";

const when = (iso: string) => (iso ? new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", timeZone: APP_TIMEZONE }).format(new Date(iso)) : "never");
/** "2026-12-16 13:47" -> "16/12/2026 13:47" */
const bankTime = (s: string) => (s ? `${formatIsoDate(s.slice(0, 10))}${s.length > 10 ? s.slice(10) : ""}` : "");
const rate = (n: number) => n.toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/**
 * Settings: the exchange rates LifeVault converts with (Sampath Bank), when they took effect and
 * when the app last checked, a Refresh button and which of the bank's columns to use.
 */
export function ExchangeRatesCard() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useFx();
  const [busy, setBusy] = useState(false);

  async function apply(p: Promise<FxView>, done?: (v: FxView) => void) {
    setBusy(true);
    try {
      const v = await p;
      qc.setQueryData(fxKey, v);
      // Spending totals and the Payments "Paid" box are converted with these rates.
      await Promise.all([qc.invalidateQueries({ queryKey: ["spending"] }), qc.invalidateQueries({ queryKey: payKeys.all })]);
      done?.(v);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const latest = data?.latest;
  const prev = data?.previous;
  const codes = latest ? Object.keys(latest.rates).sort((a, b) => (a === "USD" ? -1 : b === "USD" ? 1 : a.localeCompare(b))) : [];
  const col = FX_COLUMNS.findIndex((c) => c.id === data?.column);

  return (
    <Card data-testid="fx-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Banknote className="size-5" />
          Exchange rates
        </CardTitle>
        <CardDescription>
          Payments and purchases in USD and other currencies are counted in LKR at{" "}
          <a href={data?.sourceUrl ?? "https://www.sampath.lk/rates-and-charges?activeTab=exchange-rates"} target="_blank" rel="noreferrer" className="text-foreground inline-flex items-center gap-0.5 underline underline-offset-4">
            Sampath Bank&apos;s rates
            <ExternalLink className="size-3" />
          </a>
          , using the rate of the day you paid. LifeVault checks a few times a day; the bank usually changes them once a working day.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
        {error && <p className="text-destructive text-sm">Couldn&apos;t load the exchange rates.</p>}
        {data && !data.enabled && <p className="text-muted-foreground text-sm">Your main currency isn&apos;t LKR, so amounts aren&apos;t converted.</p>}
        {data && (
          <>
            {latest ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums" data-testid="fx-table">
                  <thead>
                    <tr className="text-muted-foreground text-xs">
                      <th className="py-1 pr-2 text-left font-medium">1 unit = LKR</th>
                      {FX_COLUMNS.map((c) => (
                        <th key={c.id} className={cn("px-2 py-1 text-right font-medium", c.id === data.column && "text-primary")}>
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {codes.map((code) => {
                      const q = latest.rates[code];
                      const before = prev?.rates[code]?.[col];
                      const delta = before ? q[col] - before : 0;
                      return (
                        <tr key={code} className="border-t" data-testid={`fx-row-${code}`}>
                          <td className="py-1.5 pr-2 font-medium">{code}</td>
                          {q.map((v, i) => (
                            <td key={i} className={cn("px-2 py-1.5 text-right", i === col && "text-primary font-semibold")}>
                              {rate(v)}
                              {i === col && delta !== 0 && (
                                <span className="text-muted-foreground block text-[10px] font-normal" title={`Since ${formatIsoDate(prev!.date)}`}>
                                  {delta > 0 ? "▲" : "▼"} {rate(Math.abs(delta))}
                                </span>
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">No rates yet. Until LifeVault reaches the bank, amounts in other currencies are shown as they are.</p>
            )}

            <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              {latest?.manual && (
                <>
                  <dt>Rates in use</dt>
                  <dd className="text-foreground" data-testid="fx-manual">
                    Entered by you for {formatIsoDate(latest.date)}
                  </dd>
                </>
              )}
              {latest?.effective && (
                <>
                  <dt>Bank&apos;s rates from</dt>
                  <dd className="text-foreground" data-testid="fx-effective">
                    {bankTime(latest.effective)}
                  </dd>
                </>
              )}
              <dt>Last refreshed</dt>
              <dd className="text-foreground" data-testid="fx-checked">
                {when(data.checkedAt)}
              </dd>
              {data.lastError && (
                <>
                  <dt>Last try</dt>
                  <dd className="text-destructive" data-testid="fx-error">
                    {when(data.attemptedAt)}: {data.lastError}.{latest ? " Using the last rates known." : ""}
                  </dd>
                </>
              )}
            </dl>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="space-y-1 sm:w-56">
                <Label htmlFor="fx-column">Convert with</Label>
                <select
                  id="fx-column"
                  value={data.column}
                  disabled={busy}
                  onChange={(e) =>
                    apply(api<FxView>("/api/fx", { method: "PUT", body: { column: e.target.value } }), (v) => toast.success(`Converting at the ${fxColumnLabel(v.column as FxColumn)} rate`))
                  }
                  className={selectClass}
                >
                  {FX_COLUMNS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                      {c.id === "OD_BUY" ? " (default)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => apply(api<FxView>("/api/fx", { method: "POST" }), (v) => (v.lastError ? toast.error(v.lastError) : toast.success("Rates refreshed")))}
              >
                <RefreshCw className={cn(busy && "animate-spin")} />
                {busy ? "Refreshing…" : "Refresh now"}
              </Button>
            </div>
            <ManualRates
              key={latest?.rates.USD?.join("/") ?? "none"}
              current={latest?.rates.USD}
              busy={busy}
              open={Boolean(data.lastError)}
              onSave={(rates) => apply(api<FxView>("/api/fx", { method: "PUT", body: { currency: "USD", rates } }), () => toast.success("USD rates saved"))}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * For when LifeVault can't read Sampath's feed (the site sometimes asks for a browser check):
 * type the USD rates from the bank's page. They apply from today until the bank's rates come through again.
 */
function ManualRates({ current, busy, open, onSave }: { current?: [number, number, number]; busy: boolean; open: boolean; onSave: (r: [number, number, number]) => void }) {
  const [error, setError] = useState("");
  return (
    <details className="group rounded-lg border px-3" open={open} data-testid="fx-manual-form">
      <summary className="flex h-10 cursor-pointer list-none items-center text-sm font-medium">Enter today&apos;s USD rates yourself</summary>
      <form
        noValidate
        className="space-y-3 pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const vals = FX_COLUMNS.map((c) => Number(String(f.get(c.id) ?? "").replace(/,/g, "").trim()));
          if (vals.some((v) => !Number.isFinite(v) || v <= 0 || v > 1_000_000)) return setError("Enter all three rates, like 327.90");
          setError("");
          onSave(vals as [number, number, number]);
        }}
      >
        <p className="text-muted-foreground text-xs">Copy them from Sampath&apos;s Exchange rates page (USD row). They&apos;re used from today until the bank&apos;s own rates come through again.</p>
        <div className="grid grid-cols-3 gap-2">
          {FX_COLUMNS.map((c, i) => (
            <div key={c.id} className="space-y-1">
              <Label htmlFor={`fx-manual-${c.id}`} className="text-xs">
                {c.label}
              </Label>
              <Input id={`fx-manual-${c.id}`} name={c.id} inputMode="decimal" defaultValue={current?.[i] ?? ""} placeholder="327.90" className="h-11 md:h-9" />
            </div>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" variant="outline" disabled={busy}>
          Save rates
        </Button>
      </form>
    </details>
  );
}
