"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FileText, Plus, Trash2, X } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FieldError, RequiredLegend, RequiredMark, selectClass } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiRequestError } from "@/lib/api";
import { useFormDraft } from "@/lib/use-form-draft";
import { formatIsoDate, todayIso } from "@/lib/format";
import { CURRENCIES } from "@/lib/payment-meta";
import { cn } from "@/lib/utils";
import { warrantyExpiry } from "@/lib/warranty";
import { errorMessage, withConfirmation } from "@/features/vault/api";
import { DropZone, FilePickers, usePendingLinks, useUploader } from "@/features/vault/attachments";
import { useWarningConfirm } from "@/features/vault/dialogs";
import { purchaseKeys, type InvoiceDTO } from "./api";

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

interface Row {
  key: number;
  /** Existing item id when editing. */
  id?: string;
  months: string;
}

const h = "h-11 md:h-9";

export function InvoiceForm({ invoice }: { invoice?: InvoiceDTO }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { confirm, element: confirmDialog } = useWarningConfirm();
  const { upload, dialog: storageDialog } = useUploader(null, "invoice");
  const [files, setFiles] = useState<File[]>([]);
  const pendingLinks = usePendingLinks("invoice");
  const [rows, setRows] = useState<Row[]>(
    invoice?.items.length ? invoice.items.map((it, i) => ({ key: i, id: it.id, months: it.warrantyMonths ? String(it.warrantyMonths) : "" })) : [{ key: 0, months: "" }],
  );
  const [nextKey, setNextKey] = useState(rows.length);
  const [purchaseDate, setPurchaseDate] = useState(invoice?.purchaseDate ?? todayIso());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const { attach: attachDraft, clear: clearDraft } = useFormDraft<Row[]>(`invoice:${invoice?.id ?? "new"}`, {
    value: rows,
    restore: (saved) => {
      if (!Array.isArray(saved) || saved.length === 0) return;
      setRows(saved);
      setNextKey(Math.max(...saved.map((r) => r.key)) + 1);
    },
  });
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setReady(true), []);

  const clear = (k: string) => setErrors((e) => (e[k] ? Object.fromEntries(Object.entries(e).filter(([x]) => x !== k)) : e));
  const inv = (k: string) => ({ "aria-invalid": errors[k] ? true : undefined, "aria-describedby": errors[k] ? `${k}-error` : undefined, onInput: () => clear(k) });
  const byId = new Map((invoice?.items ?? []).map((it) => [it.id, it]));

  function addRow() {
    setRows((r) => [...r, { key: nextKey, months: "" }]);
    setNextKey((k) => k + 1);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (k: string) => String(f.get(k) ?? "").trim();
    const num = (k: string) => (str(k) ? Number(str(k)) : 0);

    const items = rows.map((r) => {
      const p = (k: string) => `item-${r.key}-${k}`;
      return {
        ...(r.id ? { id: r.id } : {}),
        itemName: str(p("itemName")),
        brand: str(p("brand")),
        model: str(p("model")),
        serialNo: str(p("serialNo")),
        price: str(p("price")).replace(/,/g, ""),
        warrantyMonths: num(p("warrantyMonths")),
        returnDeadline: str(p("returnDeadline")),
        serviceIntervalMonths: num(p("serviceIntervalMonths")),
        notes: String(f.get(p("notes")) ?? ""),
      };
    });
    const body = {
      store: str("store"),
      purchaseDate: str("purchaseDate"),
      total: str("total").replace(/,/g, ""),
      currency: str("currency") || "LKR",
      notes: String(f.get("notes") ?? ""),
      tags: str("tags")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      items,
    };

    const found: Record<string, string> = {};
    if (!body.store) found.store = "Enter the store";
    if (!body.purchaseDate) found.purchaseDate = "Enter the purchase date";
    if (body.total && !MONEY.test(body.total)) found.total = "Use a number like 4500 or 4500.50";
    rows.forEach((r, i) => {
      const it = items[i];
      const p = (k: string) => `item-${r.key}-${k}`;
      if (!it.itemName) found[p("itemName")] = "Enter the item";
      if (it.price && !MONEY.test(it.price)) found[p("price")] = "Use a number like 4500 or 4500.50";
      if (!Number.isInteger(it.warrantyMonths) || it.warrantyMonths < 0 || it.warrantyMonths > 240) found[p("warrantyMonths")] = "0 to 240 months";
      if (!Number.isInteger(it.serviceIntervalMonths) || it.serviceIntervalMonths < 0 || it.serviceIntervalMonths > 120) found[p("serviceIntervalMonths")] = "0 to 120 months";
      if (it.returnDeadline && body.purchaseDate && it.returnDeadline < body.purchaseDate) found[p("returnDeadline")] = "Before the purchase date";
    });
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(Object.keys(found)[0])?.focus();
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      const res = await withConfirmation(
        (ack) =>
          invoice
            ? api<{ invoice: InvoiceDTO }>(`/api/invoices/${invoice.id}`, {
                method: "PUT",
                body: { invoice: { ...body, acknowledgeWarnings: ack }, expectedUpdatedAt: invoice.updatedAt },
              })
            : api<{ invoice: InvoiceDTO }>("/api/invoices", { method: "POST", body: { ...body, acknowledgeWarnings: ack } }),
        confirm,
      );
      if (!res) return;
      if (files.length) await upload(files, res.invoice.id);
        if (pendingLinks.links.length) await pendingLinks.saveAll(res.invoice.id, confirm);
      await Promise.all([qc.invalidateQueries({ queryKey: purchaseKeys.all }), qc.invalidateQueries({ queryKey: ["payments"] })]);
      clearDraft();
      toast.success(invoice ? "Changes saved" : "Purchase saved");
      router.push(`/purchases/${res.invoice.id}`);
    } catch (err) {
      // Server validation names the field, e.g. "items.1.returnDeadline" -> that row's input.
      const raw = err instanceof ApiRequestError && typeof err.extra.field === "string" ? err.extra.field.replace(/^invoice\./, "") : null;
      const m = raw ? /^items\.(\d+)\.(\w+)$/.exec(raw) : null;
      const field = m && rows[Number(m[1])] ? `item-${rows[Number(m[1])].key}-${m[2]}` : raw;
      if (field && document.getElementById(field)) {
        setErrors({ [field]: errorMessage(err) });
        document.getElementById(field)?.focus();
      } else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={attachDraft} onSubmit={submit} method="post" noValidate className="space-y-4">
      {!invoice && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Receipt</CardTitle>
            <CardDescription>Photo or PDF of the bill. Photos are shrunk and stripped of location data before upload. Warranty cards can be added per item after saving.</CardDescription>
          </CardHeader>
          <CardContent>
            <DropZone onFiles={(fs) => setFiles((cur) => [...cur, ...fs])} className="space-y-3">
              {files.length > 0 && (
                <ul className="flex flex-wrap gap-2" data-testid="pending-files">
                  {files.map((file, i) => (
                    <li key={`${file.name}-${i}`} className="bg-muted flex max-w-full items-center gap-2 rounded-lg py-1 pr-1 pl-3 text-sm">
                      <FileText className="size-4 shrink-0" />
                      <span className="truncate">{file.name}</span>
                      <button type="button" className="hover:bg-background rounded p-1" aria-label={`Remove ${file.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}>
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {pendingLinks.chips}
              <FilePickers onFiles={(fs) => setFiles((cur) => [...cur, ...fs])} onLink={pendingLinks.add} />
            </DropZone>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <RequiredLegend className="sm:col-span-2" />
          <div className="space-y-1">
            <Label htmlFor="store">
              Store
              <RequiredMark />
            </Label>
            <Input id="store" name="store" maxLength={120} defaultValue={invoice?.store} placeholder="Abans, Singer, Daraz…" aria-required="true" className={h} {...inv("store")} />
            <FieldError id="store-error" message={errors.store} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="purchaseDate">
              Purchase date
              <RequiredMark />
            </Label>
            <Input
              id="purchaseDate"
              name="purchaseDate"
              type="date"
              value={purchaseDate}
              onChange={(e) => (setPurchaseDate(e.target.value), clear("purchaseDate"))}
              aria-required="true"
              className={h}
              aria-invalid={errors.purchaseDate ? true : undefined}
              aria-describedby={errors.purchaseDate ? "purchaseDate-error" : undefined}
            />
            <FieldError id="purchaseDate-error" message={errors.purchaseDate} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="total">Total</Label>
            <div className="flex gap-2">
              <select id="currency" name="currency" defaultValue={invoice?.currency ?? "LKR"} className={cn(selectClass, "w-24 shrink-0 px-2")} aria-label="Currency">
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <Input id="total" name="total" inputMode="decimal" defaultValue={invoice?.total} placeholder="Adds up the items if blank" className={h} {...inv("total")} />
            </div>
            <FieldError id="total-error" message={errors.total} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="tags">Tags</Label>
            <Input id="tags" name="tags" defaultValue={invoice?.tags.join(", ")} placeholder="home, kitchen" className={h} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" name="notes" rows={2} maxLength={5000} defaultValue={invoice?.notes} placeholder="Invoice number, salesperson, delivery…" />
          </div>
        </CardContent>
      </Card>

      {rows.map((r, idx) => {
        const it = r.id ? byId.get(r.id) : undefined;
        const p = (k: string) => `item-${r.key}-${k}`;
        const expiry = warrantyExpiry(purchaseDate, Number(r.months) || 0);
        return (
          <Card key={r.key} data-testid="item-row">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">Item {rows.length > 1 ? idx + 1 : ""}</CardTitle>
              {rows.length > 1 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setRows((cur) => cur.filter((x) => x.key !== r.key))} aria-label={`Remove item ${idx + 1}`}>
                  <Trash2 />
                  Remove
                </Button>
              )}
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={p("itemName")}>
                  Item
                  <RequiredMark />
                </Label>
                <Input id={p("itemName")} name={p("itemName")} maxLength={120} defaultValue={it?.itemName} placeholder="Refrigerator" aria-required="true" className={h} {...inv(p("itemName"))} />
                <FieldError id={`${p("itemName")}-error`} message={errors[p("itemName")]} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={p("brand")}>Brand</Label>
                <Input id={p("brand")} name={p("brand")} maxLength={80} defaultValue={it?.brand} placeholder="Samsung" className={h} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={p("model")}>Model</Label>
                <Input id={p("model")} name={p("model")} maxLength={80} defaultValue={it?.model} placeholder="RT42" className={h} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={p("serialNo")}>Serial no.</Label>
                <Input id={p("serialNo")} name={p("serialNo")} maxLength={80} defaultValue={it?.serialNo} className={`${h} font-mono`} autoCapitalize="characters" />
              </div>
              <div className="space-y-1">
                <Label htmlFor={p("price")}>Price</Label>
                <Input id={p("price")} name={p("price")} inputMode="decimal" defaultValue={it?.price} placeholder="185000" className={h} {...inv(p("price"))} />
                <FieldError id={`${p("price")}-error`} message={errors[p("price")]} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={p("warrantyMonths")}>Warranty (months)</Label>
                <Input
                  id={p("warrantyMonths")}
                  name={p("warrantyMonths")}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={240}
                  value={r.months}
                  onChange={(e) => {
                    const v = e.target.value;
                    setRows((cur) => cur.map((x) => (x.key === r.key ? { ...x, months: v } : x)));
                    clear(p("warrantyMonths"));
                  }}
                  placeholder="12"
                  className={h}
                  aria-invalid={errors[p("warrantyMonths")] ? true : undefined}
                />
                <FieldError id={`${p("warrantyMonths")}-error`} message={errors[p("warrantyMonths")]} />
                <p className="text-muted-foreground text-xs" data-testid="expiry-preview">
                  {expiry ? `Covered until ${formatIsoDate(expiry)}` : "Leave blank if there's no warranty."}
                </p>
              </div>
              <div className="space-y-1">
                <Label htmlFor={p("returnDeadline")}>Return by</Label>
                <Input id={p("returnDeadline")} name={p("returnDeadline")} type="date" defaultValue={it?.returnDeadline} className={h} {...inv(p("returnDeadline"))} />
                <FieldError id={`${p("returnDeadline")}-error`} message={errors[p("returnDeadline")]} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={p("serviceIntervalMonths")}>Service every (months)</Label>
                <Input
                  id={p("serviceIntervalMonths")}
                  name={p("serviceIntervalMonths")}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={120}
                  defaultValue={it?.serviceIntervalMonths || ""}
                  placeholder="6"
                  className={h}
                  {...inv(p("serviceIntervalMonths"))}
                />
                <FieldError id={`${p("serviceIntervalMonths")}-error`} message={errors[p("serviceIntervalMonths")]} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={p("notes")}>Item notes</Label>
                <Textarea id={p("notes")} name={p("notes")} rows={2} maxLength={2000} defaultValue={it?.notes} placeholder="Warranty terms, service centre phone…" />
              </div>
            </CardContent>
          </Card>
        );
      })}

      <Button type="button" variant="outline" onClick={addRow}>
        <Plus />
        Add another item
      </Button>

      {formError && (
        <p role="alert" className="text-destructive text-sm">
          {formError}
        </p>
      )}
      <div className="max-md:glass sticky bottom-[calc(4.5rem+max(0.75rem,env(safe-area-inset-bottom)))] z-30 flex gap-2 rounded-2xl border p-2 md:static md:rounded-none md:border-0 md:p-0">
        <Button type="submit" size="lg" className="h-12 flex-1 text-base sm:flex-none" disabled={!ready || busy}>
          {busy ? "Saving…" : invoice ? "Save changes" : "Save"}
        </Button>
        <Button type="button" variant="outline" size="lg" className="h-12" onClick={() => (clearDraft(), router.back())}>
          Cancel
        </Button>
      </div>
      {confirmDialog}
      {storageDialog}
      {pendingLinks.dialog}
    </form>
  );
}
