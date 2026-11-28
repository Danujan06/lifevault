"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, ShieldCheck, Trash2, Undo2, Wrench } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { formatIsoDate, formatMoney, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/features/vault/api";
import { AttachmentGrid } from "@/features/vault/attachments";
import { claimItem, purchaseKeys, useInvoice, type PurchaseItemDTO } from "./api";
import { ClaimPackButton } from "./claim-pack";
import { WarrantyBadge, WarrantyBar } from "./warranty-bits";

export function InvoiceDetail({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data, isLoading, error } = useInvoice(id);
  const [highlight, setHighlight] = useState<string | null>(null);

  // Deep links (#item-<id>) arrive before the data; scroll once the item is on the page.
  useEffect(() => {
    if (!data) return;
    const hash = window.location.hash.slice(1);
    if (!hash.startsWith("item-")) return;
    const el = document.getElementById(hash);
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHighlight(hash.slice(5));
  }, [data]);

  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (error || !data) {
    return (
      <div className="space-y-3">
        <p className="text-destructive text-sm">This purchase doesn&apos;t exist or couldn&apos;t be loaded.</p>
        <Button asChild variant="outline">
          <Link href="/purchases">Back to Purchases</Link>
        </Button>
      </div>
    );
  }
  const { invoice, attachments, itemAttachments } = data;

  async function remove() {
    if (!confirm(`Delete the ${invoice.store} purchase with its ${invoice.items.length} item(s) and files? Upcoming reminders are removed; files go to your Drive trash for 30 days.`)) return;
    try {
      await api(`/api/invoices/${id}`, { method: "DELETE" });
      await Promise.all([qc.invalidateQueries({ queryKey: purchaseKeys.all }), qc.invalidateQueries({ queryKey: ["payments"] })]);
      toast.success("Deleted");
      router.push("/purchases");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <Link href="/purchases" className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Purchases
      </Link>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{invoice.store}</h1>
          <p className="text-muted-foreground text-sm">
            Bought {formatIsoDate(invoice.purchaseDate)} · {invoice.items.length} item{invoice.items.length === 1 ? "" : "s"}
            {invoice.total && ` · ${formatMoney(Number(invoice.total), invoice.currency)}`}
          </p>
        </div>
        <div className="flex gap-1">
          <Button asChild variant="outline" size="icon" className="size-11 md:size-9" aria-label="Edit">
            <Link href={`/purchases/${id}/edit`}>
              <Pencil />
            </Link>
          </Button>
          <Button variant="outline" size="icon" className="text-destructive size-11 md:size-9" onClick={remove} aria-label="Delete">
            <Trash2 />
          </Button>
        </div>
      </div>
      {(invoice.notes || invoice.tags.length > 0) && (
        <Card>
          <CardContent className="space-y-2 text-sm">
            {invoice.notes && <p className="text-muted-foreground whitespace-pre-wrap">{invoice.notes}</p>}
            {invoice.tags.length > 0 && <p className="text-muted-foreground text-xs">Tags: {invoice.tags.join(", ")}</p>}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Receipt</CardTitle>
        </CardHeader>
        <CardContent>
          <AttachmentGrid ownerId={id} ownerType="invoice" attachments={attachments} emptyText="No receipt yet." />
        </CardContent>
      </Card>

      <h2 className="pt-2 text-lg font-semibold">Items</h2>
      <ul className="space-y-4">
        {invoice.items.map((it) => (
          <ItemCard key={it.id} item={it} files={itemAttachments[it.id] ?? []} receipt={attachments} highlighted={highlight === it.id} />
        ))}
      </ul>
    </div>
  );
}

type Files = NonNullable<ReturnType<typeof useInvoice>["data"]>["attachments"];

function ItemCard({ item, files, receipt, highlighted }: { item: PurchaseItemDTO; files: Files; receipt: Files; highlighted: boolean }) {
  const qc = useQueryClient();
  const [claimOpen, setClaimOpen] = useState(false);
  const sub = [item.brand, item.model].filter(Boolean).join(" ");
  const returnOpen = item.returnDeadline && item.returnDeadline >= todayIso();

  async function unclaim() {
    try {
      await claimItem(item.id, null);
      await Promise.all([qc.invalidateQueries({ queryKey: purchaseKeys.all }), qc.invalidateQueries({ queryKey: ["payments"] })]);
      toast.success("Claim withdrawn");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <li id={`item-${item.id}`} className="scroll-mt-20" data-testid="invoice-item">
      <Card className={cn(highlighted && "ring-primary ring-2")}>
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="text-base break-words">{item.itemName}</CardTitle>
              {sub && <p className="text-muted-foreground text-sm">{sub}</p>}
            </div>
            <WarrantyBadge status={item.status} />
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <WarrantyBar item={item} />
          <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-3">
            {item.price && <Fact label="Price" value={formatMoney(Number(item.price), item.currency)} />}
            {item.serialNo && <Fact label="Serial no." value={item.serialNo} mono />}
            <Fact label="Warranty" value={item.warrantyMonths ? `${item.warrantyMonths} months, to ${formatIsoDate(item.warrantyExpiry)}` : "None"} />
            {item.returnDeadline && (
              <Fact label="Return by" value={`${formatIsoDate(item.returnDeadline)}${returnOpen ? "" : " (closed)"}`} icon={<Undo2 className="size-3" />} />
            )}
            {item.serviceIntervalMonths > 0 && (
              <Fact
                label={`Service every ${item.serviceIntervalMonths} months`}
                value={item.nextService ? `Next ${formatIsoDate(item.nextService)}` : "—"}
                icon={<Wrench className="size-3" />}
              />
            )}
          </div>
          {item.notes && <p className="text-muted-foreground whitespace-pre-wrap">{item.notes}</p>}

          <div className="flex flex-wrap gap-2">
            {item.warrantyMonths > 0 && !item.claimedAt && (
              <Button variant="outline" onClick={() => setClaimOpen(true)}>
                <ShieldCheck />
                Record a warranty claim
              </Button>
            )}
            {item.claimedAt && (
              <Button variant="ghost" onClick={unclaim}>
                Withdraw claim
              </Button>
            )}
            {item.warrantyMonths > 0 && <ClaimPackButton item={item} receipt={receipt} files={files} />}
          </div>

          <div>
            <p className="text-muted-foreground mb-2 text-xs font-medium">Warranty card and photos</p>
            <AttachmentGrid ownerId={item.id} ownerType="purchase_item" attachments={files} emptyText="No warranty card yet." />
          </div>
        </CardContent>
      </Card>
      <ClaimDialog item={item} open={claimOpen} onOpenChange={setClaimOpen} />
    </li>
  );
}

function ClaimDialog({ item, open, onOpenChange }: { item: PurchaseItemDTO; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [date, setDate] = useState(todayIso());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(o) => (setErr(null), onOpenChange(o))}>
      <DialogContent>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await claimItem(item.id, date);
              await Promise.all([qc.invalidateQueries({ queryKey: purchaseKeys.all }), qc.invalidateQueries({ queryKey: ["payments"] })]);
              toast.success("Claim recorded");
              onOpenChange(false);
            } catch (error) {
              setErr(errorMessage(error));
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>Warranty claim: {item.itemName}</DialogTitle>
            <DialogDescription>The warranty reminder stops. You can withdraw the claim later.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="claimedOn">Claimed on</Label>
            <Input id="claimedOn" type="date" value={date} max={item.warrantyExpiry && item.warrantyExpiry < todayIso() ? item.warrantyExpiry : todayIso()} onChange={(e) => setDate(e.target.value)} className="h-11 md:h-9" />
          </div>
          {err && (
            <p role="alert" className="text-destructive text-sm">
              {err}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={busy || !date}>
              {busy ? "Saving…" : "Record claim"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Fact({ label, value, mono, icon }: { label: string; value: string; mono?: boolean; icon?: React.ReactNode }) {
  return (
    <div>
      <p className="text-muted-foreground flex items-center gap-1 text-xs">
        {icon}
        {label}
      </p>
      <p className={cn("font-medium break-words", mono && "font-mono")}>{value}</p>
    </div>
  );
}
