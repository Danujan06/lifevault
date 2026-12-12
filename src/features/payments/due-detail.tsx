"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, FileText, Paperclip, Pencil, ShieldCheck, StickyNote } from "@/components/icons";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { formatIsoDate, formatMoney } from "@/lib/format";
import { timelineMeta } from "@/lib/timeline-meta";
import { REPEAT_LABEL, type TaskDTO } from "@/features/tasks/api";
import { TaskDialog } from "@/features/tasks/task-dialog";
import type { AttachmentDTO } from "@/features/vault/api";
import { AttachmentGrid } from "@/features/vault/attachments";
import { useDue } from "./api";
import { useDueActions } from "./due-row";
import { PayDialog } from "./pay-dialog";
import { UrgencyBadge } from "./urgency-badge";

/**
 * Everything needed to act on one due item. For renewals and insurance this is the
 * "renewal view": the linked document, last payments and the previous cycle side by side.
 */
export function DueDetail({ id }: { id: string }) {
  const { data, isLoading, error } = useDue(id);
  const [payOpen, setPayOpen] = useState(false);

  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (error || !data) return <p className="text-destructive text-sm">This item doesn&apos;t exist or couldn&apos;t be loaded.</p>;
  return <DueDetailView data={data} payOpen={payOpen} setPayOpen={setPayOpen} />;
}

type DueDetailData = NonNullable<ReturnType<typeof useDue>["data"]>;

function DueDetailView({ data, payOpen, setPayOpen }: { data: DueDetailData; payOpen: boolean; setPayOpen: (v: boolean) => void }) {
  const { item, obligation, document, payments, previous, recentPayments, purchase, memo, task } = data;
  const a = useDueActions(item);
  const payable = item.kind === "PAY" || item.kind === "CONFIRM_DEBIT";
  const open = item.status === "OPEN";
  const backHref = obligation
    ? `/payments/${obligation.id}`
    : document
      ? `/vault/${document.id}`
      : purchase
        ? `/purchases/${purchase.invoiceId}`
        : memo
          ? `/memos/${memo.id}`
          : task
            ? "/todos"
            : "/";
  const backLabel = obligation?.title ?? document?.title ?? purchase?.itemName ?? memo?.title ?? (task ? "To-dos" : "Home");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={backHref} className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> {backLabel}
      </Link>

      <div>
        <p className="text-muted-foreground text-sm">
          {timelineMeta(item).label}
          {item.kind === "STATEMENT" && " · statement"}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight break-words">{item.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span>Due {formatIsoDate(item.dueDate)}</span>
          {open ? (
            <UrgencyBadge urgency={item.urgency} daysLeft={item.daysLeft} dueDate={item.dueDate} />
          ) : (
            <span className="text-muted-foreground">· {item.status === "DONE" ? "Done" : item.status === "SKIPPED" ? "Skipped" : "Cancelled"}</span>
          )}
          {item.snoozed && <span className="text-muted-foreground">· snoozed until {formatIsoDate(item.snoozedUntil)}</span>}
        </div>
        {item.expectedAmount && <p className="mt-2 text-2xl font-semibold">{formatMoney(Number(item.expectedAmount), item.currency || "LKR")}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        {open && payable && (
          <Button size="lg" className="h-12" onClick={() => setPayOpen(true)}>
            <Check />
            {item.kind === "CONFIRM_DEBIT" ? "Confirm the debit" : "Mark paid"}
          </Button>
        )}
        {open && item.kind === "EXPIRY" && document && (
          <Button asChild size="lg" className="h-12">
            <Link href={`/vault/${document.id}/edit`}>
              <Pencil />
              Renewed: update expiry date
            </Link>
          </Button>
        )}
        {open && !payable && (
          <Button size="lg" variant="outline" className="h-12" onClick={() => a.done()}>
            <Check />
            {item.kind === "STATEMENT" ? "Statement checked" : item.kind === "SERVICE" ? "Serviced" : "Done"}
          </Button>
        )}
        {open && (
          <>
            <Button size="lg" variant="outline" className="h-12" onClick={() => a.snooze(1)}>
              Snooze 1 day
            </Button>
            <Button size="lg" variant="ghost" className="h-12" onClick={a.skip}>
              Skip
            </Button>
          </>
        )}
        {!open && item.status !== "CANCELLED" && (
          <Button size="lg" variant="outline" className="h-12" onClick={a.undo}>
            Undo
          </Button>
        )}
      </div>

      {payments.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payment</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {payments.map((p) => (
              <div key={p.id} className="space-y-3">
                <p>
                  <span className="font-medium">{formatMoney(Number(p.amount), p.currency)}</span> paid {formatIsoDate(p.paidOn)}
                  {p.note && <span className="text-muted-foreground"> · {p.note}</span>}
                </p>
                <ProofFiles paymentId={p.id} hasProof={p.proofCount > 0} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {document && <DocumentFiles documentId={document.id} renewal={item.kind === "EXPIRY" || obligation?.type === "INSURANCE" || obligation?.type === "RENEWAL"} />}
      {purchase && <PurchaseContext purchase={purchase} />}
      {task && <TaskContext taskId={task.id} notes={task.notes} />}
      {memo && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Memo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Link href={`/memos/${memo.id}`} className="hover:border-primary/40 flex items-start gap-3 rounded-lg border p-3" data-testid="memo-link">
              <StickyNote className="text-primary mt-0.5 size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{memo.title}</p>
                {memo.body && <p className="text-muted-foreground line-clamp-3 text-xs whitespace-pre-wrap">{memo.body}</p>}
              </div>
            </Link>
          </CardContent>
        </Card>
      )}

      {(document || recentPayments.length > 0 || previous) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">For reference</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {document && (
              <Link href={`/vault/${document.id}`} className="hover:border-primary/40 flex items-center gap-3 rounded-lg border p-3">
                <FileText className="text-primary size-5" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{document.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {document.issuer && `${document.issuer} · `}
                    {document.expiryDate ? `expires ${formatIsoDate(document.expiryDate)}` : "open the document and its files"}
                  </p>
                </div>
              </Link>
            )}
            {obligation?.provider && (
              <p>
                <span className="text-muted-foreground">Provider: </span>
                {obligation.provider}
              </p>
            )}
            {previous && (
              <p>
                <span className="text-muted-foreground">Previous: </span>
                {previous.title} · due {formatIsoDate(previous.dueDate)}
              </p>
            )}
            {recentPayments.length > 0 && (
              <div>
                <p className="text-muted-foreground mb-1">Last payments</p>
                <ul className="space-y-1">
                  {recentPayments.map((p) => (
                    <li key={p.id} className="flex justify-between gap-2">
                      <span>{formatIsoDate(p.paidOn)}</span>
                      <span className="font-medium">{formatMoney(Number(p.amount), p.currency)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {obligation && (
              <Link href={`/payments/${obligation.id}`} className="text-primary inline-block underline-offset-4 hover:underline">
                Open {obligation.title}
              </Link>
            )}
          </CardContent>
        </Card>
      )}

      {payable && (
        <PayDialog
          item={item}
          open={payOpen}
          onOpenChange={setPayOpen}
          onPaid={() => {
            void a.refresh();
            toast.success(item.kind === "CONFIRM_DEBIT" ? "Debit confirmed" : "Marked paid", { action: { label: "Undo", onClick: () => void a.undo() } });
          }}
        />
      )}
    </div>
  );
}

function ProofFiles({ paymentId, hasProof }: { paymentId: string; hasProof: boolean }) {
  const [show, setShow] = useState(hasProof);
  if (!show) {
    return (
      <Button variant="outline" size="sm" onClick={() => setShow(true)}>
        <Paperclip />
        Add proof
      </Button>
    );
  }
  return <PaymentAttachments paymentId={paymentId} />;
}

function PaymentAttachments({ paymentId }: { paymentId: string }) {
  const { data } = useQuery({
    queryKey: ["payments", "proof", paymentId],
    queryFn: () => api<{ attachments: AttachmentDTO[] }>(`/api/attachments?ownerType=payment&ownerId=${paymentId}`).then((r) => r.attachments),
  });
  return <AttachmentGrid ownerId={paymentId} ownerType="payment" attachments={data ?? []} />;
}

/** Warranty / return / service items: the product, where it was bought, and the receipt right here. */
function PurchaseContext({ purchase }: { purchase: NonNullable<DueDetailData["purchase"]> }) {
  const { data } = useQuery({
    queryKey: ["purchases", "receipts", purchase.invoiceId],
    queryFn: () => api<{ attachments: AttachmentDTO[] }>(`/api/attachments?ownerType=invoice&ownerId=${purchase.invoiceId}`).then((r) => r.attachments),
  });
  const sub = [purchase.brand, purchase.model].filter(Boolean).join(" ");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Purchase</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Link href={`/purchases/${purchase.invoiceId}#item-${purchase.itemId}`} className="hover:border-primary/40 flex items-center gap-3 rounded-lg border p-3" data-testid="purchase-link">
          <ShieldCheck className="text-primary size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{purchase.itemName}</p>
            <p className="text-muted-foreground text-xs">
              {sub && `${sub} · `}
              {purchase.store} · bought {formatIsoDate(purchase.purchaseDate)}
              {purchase.warrantyExpiry && ` · warranty to ${formatIsoDate(purchase.warrantyExpiry)}`}
              {purchase.claimedAt && ` · claimed ${formatIsoDate(purchase.claimedAt)}`}
            </p>
          </div>
        </Link>
        <div>
          <p className="text-muted-foreground mb-2 text-xs">Receipt</p>
          <AttachmentGrid ownerId={purchase.invoiceId} ownerType="invoice" attachments={data ?? []} />
        </div>
      </CardContent>
    </Card>
  );
}

/** Renewal view: last year's policy right here, and the place to drop the new one. */
function DocumentFiles({ documentId, renewal }: { documentId: string; renewal: boolean }) {
  const { data } = useQuery({
    queryKey: ["vault", "files", documentId],
    queryFn: () => api<{ attachments: AttachmentDTO[] }>(`/api/attachments?ownerType=vault_record&ownerId=${documentId}`).then((r) => r.attachments),
  });
  return (
    <Card data-testid="document-files">
      <CardHeader>
        <CardTitle className="text-base">{renewal ? "Policy and documents" : "Document files"}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {renewal && <p className="text-muted-foreground text-xs">Renewed? Add the new policy or licence here; older files stay for reference.</p>}
        <AttachmentGrid ownerId={documentId} attachments={data ?? []} emptyText="No files on the linked document yet." />
      </CardContent>
    </Card>
  );
}

/** To-do items: notes, and edit right here (changes apply to upcoming dates). */
function TaskContext({ taskId, notes }: { taskId: string; notes: string }) {
  const [open, setOpen] = useState(false);
  const { data } = useQuery({ queryKey: ["tasks", "one", taskId], queryFn: () => api<{ task: TaskDTO }>(`/api/tasks/${taskId}`).then((r) => r.task) });
  return (
    <Card data-testid="task-context">
      <CardHeader>
        <CardTitle className="text-base">To-do</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {notes ? <p className="whitespace-pre-wrap">{notes}</p> : <p className="text-muted-foreground">No notes.</p>}
        {data && data.repeat !== "NONE" && <p className="text-muted-foreground text-xs">{REPEAT_LABEL[data.repeat]}. Marking this one done keeps the next date.</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setOpen(true)} disabled={!data}>
            <Pencil />
            Edit to-do
          </Button>
          <Button asChild variant="ghost">
            <Link href="/todos">All to-dos</Link>
          </Button>
        </div>
      </CardContent>
      {data && <TaskDialog open={open} onOpenChange={setOpen} task={data} />}
    </Card>
  );
}
