"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileText, Paperclip, Pencil, Trash2 } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { formatIsoDate, formatMoney } from "@/lib/format";
import { describeSchedule, OBLIGATION_META } from "@/lib/payment-meta";
import { errorMessage } from "@/features/vault/api";
import { LkrHint } from "@/features/fx/api";
import { payKeys, useObligation } from "./api";
import { DueRow } from "./due-row";
import { installmentProgress } from "./obligation-list";

export function ObligationDetail({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data, isLoading, error } = useObligation(id);

  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (error || !data) {
    return (
      <div className="space-y-3">
        <p className="text-destructive text-sm">This payment doesn&apos;t exist or couldn&apos;t be loaded.</p>
        <Button asChild variant="outline">
          <Link href="/payments">Back to Payments</Link>
        </Button>
      </div>
    );
  }
  const { obligation: o, upcoming, history, payments } = data;
  const meta = OBLIGATION_META[o.type];
  const Icon = meta.icon;
  const progress = installmentProgress(o);

  async function remove() {
    if (!confirm(`Delete "${o.title}"? Upcoming reminders are removed; payment history is kept.`)) return;
    try {
      await api(`/api/obligations/${id}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: payKeys.all });
      toast.success("Deleted");
      router.push("/payments");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <Link href="/payments" className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Payments
      </Link>
      <div className="flex items-start gap-3">
        <div className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-xl">
          <Icon className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight break-words">
            {o.title}
            {o.cardLast4 && <span className="text-muted-foreground font-mono text-lg"> ••{o.cardLast4}</span>}
          </h1>
          <p className="text-muted-foreground text-sm">
            {meta.label}
            {o.provider && ` · ${o.provider}`}
          </p>
        </div>
        <div className="flex gap-1">
          <Button asChild variant="outline" size="icon" className="size-11 md:size-9" aria-label="Edit">
            <Link href={`/payments/${id}/edit`}>
              <Pencil />
            </Link>
          </Button>
          <Button variant="outline" size="icon" className="text-destructive size-11 md:size-9" onClick={remove} aria-label="Delete">
            <Trash2 />
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <Fact label="Schedule" value={describeSchedule(o)} />
          <Fact
            label="Amount"
            value={
              o.amountVaries || !o.amount ? (
                "Varies"
              ) : (
                <>
                  {formatMoney(Number(o.amount), o.currency)} <LkrHint amount={Number(o.amount)} currency={o.currency} />
                </>
              )
            }
          />
          <Fact label="Status" value={o.status === "ACTIVE" ? (o.autoDebit ? "Active · auto-debit" : "Active") : o.status === "PAUSED" ? "Paused" : "Ended"} />
          {o.forOther && <Fact label="Paying for" value={`${o.forWhom || "Someone else"} · not counted in your spending`} />}
          {o.endDate && <Fact label="Ends" value={formatIsoDate(o.endDate)} />}
          {o.paidTotal > 0 && <Fact label="Paid so far (recorded)" value={formatMoney(o.paidTotal, o.currency)} />}
          {o.vaultRecordId && (
            <div>
              <p className="text-muted-foreground text-xs">Linked document</p>
              <Link href={`/vault/${o.vaultRecordId}`} className="text-primary inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline">
                <FileText className="size-4" /> Open
              </Link>
            </div>
          )}
          {progress && (
            <div className="sm:col-span-3">
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-muted-foreground">Installments</span>
                <span>
                  {progress.paid} of {progress.total} paid · {progress.total - progress.paid} left
                </span>
              </div>
              <div className="bg-muted h-2 overflow-hidden rounded-full" role="progressbar" aria-valuenow={progress.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Installments paid">
                <div className="bg-primary h-full" style={{ width: `${progress.pct}%` }} />
              </div>
            </div>
          )}
          {o.notes && <p className="text-muted-foreground whitespace-pre-wrap sm:col-span-3">{o.notes}</p>}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Upcoming</CardTitle>
          </CardHeader>
          <CardContent>
            {upcoming.length ? (
              <ul className="divide-y">
                {upcoming.slice(0, 6).map((d) => (
                  <DueRow key={d.id} item={d} showSource={false} />
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">{o.status === "ACTIVE" ? "Nothing due." : "No reminders while this is paused or ended."}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">History</CardTitle>
          </CardHeader>
          <CardContent>
            {payments.length === 0 && history.length === 0 && <p className="text-muted-foreground text-sm">No payments recorded yet.</p>}
            <ul className="divide-y text-sm">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2" data-testid="payment-row">
                  <div className="min-w-0">
                    <p className="font-medium">{formatMoney(Number(p.amount), p.currency)}</p>
                    <p className="text-muted-foreground truncate text-xs">
                      Paid {formatIsoDate(p.paidOn)}
                      {p.note && ` · ${p.note}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {p.proofCount > 0 && (
                      <Badge variant="secondary" className="gap-1">
                        <Paperclip className="size-3" /> Proof
                      </Badge>
                    )}
                    <Link href={`/due/${p.dueItemId}`} className="text-primary text-xs underline-offset-4 hover:underline">
                      Details
                    </Link>
                  </div>
                </li>
              ))}
              {history
                .filter((h) => !payments.some((p) => p.dueItemId === h.id))
                .map((h) => (
                  <li key={h.id} className="text-muted-foreground flex justify-between py-2 text-xs">
                    <span>{h.title}</span>
                    <span>
                      {h.status === "SKIPPED" ? "Skipped" : "Done"} · {formatIsoDate(h.dueDate)}
                    </span>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}
