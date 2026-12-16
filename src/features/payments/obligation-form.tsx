"use client";

import { useQueryClient } from "@tanstack/react-query";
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
import { todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useFormDraft } from "@/lib/use-form-draft";
import { CURRENCIES, DEFAULT_PAY_OFFSETS, OBLIGATION_META, OBLIGATION_TYPES, type ObligationType } from "@/lib/payment-meta";
import { errorMessage, useVaultList, withConfirmation } from "@/features/vault/api";
import { useWarningConfirm } from "@/features/vault/dialogs";
import { payKeys, type ObligationDTO } from "./api";

const checkClass = "accent-primary size-4";
const OFFSET_CHOICES = [
  { days: 30, label: "30 days before" },
  { days: 14, label: "14 days before" },
  { days: 7, label: "7 days before" },
  { days: 3, label: "3 days before" },
  { days: 1, label: "1 day before" },
  { days: 0, label: "On the day" },
];

type RecType = "ONCE" | "MONTHLY" | "EVERY_N_MONTHS" | "YEARLY";

export function ObligationForm({ obligation, defaultType }: { obligation?: ObligationDTO; defaultType?: ObligationType }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: records } = useVaultList();
  const { confirm, element: confirmDialog } = useWarningConfirm();
  const [type, setType] = useState<ObligationType>(obligation?.type ?? defaultType ?? "UTILITY");
  const [recType, setRecType] = useState<RecType>(obligation?.recurrence.type ?? (defaultType === "RENEWAL" || defaultType === "INSURANCE" ? "YEARLY" : "MONTHLY"));
  const [varies, setVaries] = useState(obligation?.amountVaries ?? false);
  const [forOther, setForOther] = useState(obligation?.forOther ?? false);
  const [dueRuleType, setDueRuleType] = useState<"FIXED_DAY" | "AFTER_STATEMENT">(obligation?.dueRule?.type ?? "FIXED_DAY");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setReady(true), []);
  const { attach: attachDraft, clear: clearDraft } = useFormDraft(`obligation:${obligation?.id ?? `new:${defaultType ?? ""}`}`);

  const isCard = type === "CREDIT_CARD";
  const isLoan = type === "LOAN";
  const clear = (k: string) => setErrors((e) => (e[k] ? Object.fromEntries(Object.entries(e).filter(([x]) => x !== k)) : e));
  const inv = (k: string) => ({ "aria-invalid": errors[k] ? true : undefined, "aria-describedby": errors[k] ? `${k}-error` : undefined, onChange: () => clear(k) });

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (k: string) => String(f.get(k) ?? "").trim();
    const num = (k: string) => (str(k) ? Number(str(k)) : 0);

    const body = {
      type,
      title: str("title"),
      provider: str("provider"),
      amount: isCard || varies ? "" : str("amount").replace(/,/g, ""),
      amountVaries: !isCard && varies,
      currency: str("currency") || "LKR",
      recurrence: recType === "EVERY_N_MONTHS" ? { type: recType, n: num("everyN") } : { type: recType },
      startDate: str("startDate"),
      endDate: str("endDate"),
      totalInstallments: isLoan ? num("totalInstallments") : 0,
      installmentsPaidBefore: isLoan ? num("installmentsPaidBefore") : 0,
      reminderOffsets: OFFSET_CHOICES.filter((o) => f.get(`offset-${o.days}`) === "on").map((o) => o.days),
      autoDebit: f.get("autoDebit") === "on",
      vaultRecordId: str("vaultRecordId"),
      cardLast4: isCard ? str("cardLast4") : "",
      statementDay: isCard ? num("statementDay") || null : null,
      dueRule: isCard ? (dueRuleType === "FIXED_DAY" ? { type: "FIXED_DAY", day: num("dueDay") } : { type: "AFTER_STATEMENT", days: num("dueAfter") }) : null,
      status: (str("status") || "ACTIVE") as "ACTIVE" | "PAUSED" | "ENDED",
      notes: String(f.get("notes") ?? ""),
      tags: [] as string[],
      forOther,
      forWhom: forOther ? str("forWhom") : "",
    };

    const found: Record<string, string> = {};
    if (!body.title) found.title = "Enter a name";
    if (!body.startDate) found.startDate = isCard ? "Enter the date to start tracking from" : "Enter the next due date";
    if (!isCard && !varies && !/^\d{1,12}(\.\d{1,2})?$/.test(body.amount)) found.amount = "Enter the amount, like 4500 or 4500.50";
    if (recType === "EVERY_N_MONTHS" && !isCard && !(body.recurrence as { n?: number }).n) found.everyN = "How many months?";
    if (isCard) {
      if (!body.statementDay || body.statementDay > 31) found.statementDay = "Enter a day from 1 to 31";
      if (body.cardLast4 && !/^\d{4}$/.test(body.cardLast4)) found.cardLast4 = "Only the last 4 digits";
      if (dueRuleType === "FIXED_DAY" && !(num("dueDay") >= 1 && num("dueDay") <= 31)) found.dueDay = "Enter a day from 1 to 31";
      if (dueRuleType === "AFTER_STATEMENT" && !str("dueAfter")) found.dueAfter = "Enter the number of days";
    }
    if (isLoan && body.totalInstallments && body.installmentsPaidBefore >= body.totalInstallments) found.installmentsPaidBefore = "Must be less than the total";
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
          obligation
            ? api<{ obligation: ObligationDTO }>(`/api/obligations/${obligation.id}`, {
                method: "PUT",
                body: { obligation: { ...body, tags: obligation.tags, acknowledgeWarnings: ack }, expectedUpdatedAt: obligation.updatedAt },
              })
            : api<{ obligation: ObligationDTO }>("/api/obligations", { method: "POST", body: { ...body, acknowledgeWarnings: ack } }),
        confirm,
      );
      if (!res) return;
      await qc.invalidateQueries({ queryKey: payKeys.all });
      clearDraft();
      toast.success(obligation ? "Changes saved" : "Added to Payments");
      router.push(`/payments/${res.obligation.id}`);
    } catch (err) {
      const field = err instanceof ApiRequestError && typeof err.extra.field === "string" ? err.extra.field.replace(/^obligation\./, "") : null;
      if (field && document.getElementById(field)) {
        setErrors({ [field]: errorMessage(err) });
        document.getElementById(field)?.focus();
      } else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const offsets = obligation?.reminderOffsets ?? DEFAULT_PAY_OFFSETS;

  return (
    <form ref={attachDraft} onSubmit={submit} method="post" noValidate className="space-y-4">
      <Card>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <RequiredLegend className="sm:col-span-2" />
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="type">
              Type
              <RequiredMark />
            </Label>
            <select id="type" value={type} onChange={(e) => setType(e.target.value as ObligationType)} className={selectClass}>
              {OBLIGATION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {OBLIGATION_META[t].label} ({OBLIGATION_META[t].hint})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="title">
              {isCard ? "Card name" : "Name"}
              <RequiredMark />
            </Label>
            <Input
              id="title"
              name="title"
              maxLength={120}
              defaultValue={obligation?.title}
              placeholder={isCard ? "HNB Visa" : isLoan ? "Car loan" : "Electricity bill"}
              aria-required="true"
              className="h-11 md:h-9"
              {...inv("title")}
            />
            <FieldError id="title-error" message={errors.title} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="provider">{isCard ? "Bank" : "Provider"}</Label>
            <Input id="provider" name="provider" maxLength={120} defaultValue={obligation?.provider} placeholder={isCard ? "HNB" : "CEB"} className="h-11 md:h-9" />
          </div>

          {isCard ? (
            <div className="space-y-1">
              <Label htmlFor="cardLast4">Last 4 digits</Label>
              <Input id="cardLast4" name="cardLast4" inputMode="numeric" maxLength={4} defaultValue={obligation?.cardLast4} placeholder="1234" className="h-11 font-mono md:h-9" {...inv("cardLast4")} />
              <FieldError id="cardLast4-error" message={errors.cardLast4} />
              <p className="text-muted-foreground text-xs">Never the full card number.</p>
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="amount">
                Amount
                {!varies && <RequiredMark />}
              </Label>
              <div className="flex gap-2">
                <select id="currency" name="currency" defaultValue={obligation?.currency ?? "LKR"} className={cn(selectClass, "w-24 shrink-0 px-2")} aria-label="Currency">
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <Input
                  id="amount"
                  name="amount"
                  inputMode="decimal"
                  defaultValue={obligation?.amount}
                  placeholder={varies ? "Varies" : "4500"}
                  disabled={varies}
                  aria-required={!varies}
                  className="h-11 min-w-0 flex-1 md:h-9"
                  {...inv("amount")}
                />
              </div>
              <FieldError id="amount-error" message={errors.amount} />
              <label className="flex items-center gap-2 pt-1 text-sm">
                <input type="checkbox" id="amountVaries" checked={varies} onChange={(e) => (setVaries(e.target.checked), clear("amount"))} className={checkClass} /> Amount changes each time
              </label>
            </div>
          )}
          {isCard && <input type="hidden" name="currency" value={obligation?.currency ?? "LKR"} />}
          <div className="space-y-2 sm:col-span-2">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" id="forOther" name="forOther" checked={forOther} onChange={(e) => setForOther(e.target.checked)} className={`${checkClass} mt-0.5`} />
              <span>
                I&apos;m paying this for someone else
                <span className="text-muted-foreground block text-xs">
                  Like a friend&apos;s Koko or Mint Pay purchase on your account. You still get the reminders (the due date is yours), but the money isn&apos;t counted in your spending.
                </span>
              </span>
            </label>
            {forOther && (
              <div className="space-y-1 pl-6 sm:max-w-xs">
                <Label htmlFor="forWhom">Who it&apos;s for</Label>
                <Input id="forWhom" name="forWhom" maxLength={60} defaultValue={obligation?.forWhom} placeholder="Kasun" className="h-11 md:h-9" />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Schedule</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {isCard ? (
            <>
              <div className="space-y-1">
                <Label htmlFor="statementDay">
                  Statement day
                  <RequiredMark />
                </Label>
                <Input id="statementDay" name="statementDay" type="number" inputMode="numeric" min={1} max={31} defaultValue={obligation?.statementDay ?? ""} placeholder="20" aria-required="true" className="h-11 md:h-9" {...inv("statementDay")} />
                <FieldError id="statementDay-error" message={errors.statementDay} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dueRuleType">
                  Payment due
                  <RequiredMark />
                </Label>
                <div className="flex gap-2">
                  <select id="dueRuleType" value={dueRuleType} onChange={(e) => setDueRuleType(e.target.value as typeof dueRuleType)} className={selectClass}>
                    <option value="FIXED_DAY">On day…</option>
                    <option value="AFTER_STATEMENT">Days after statement…</option>
                  </select>
                  {dueRuleType === "FIXED_DAY" ? (
                    <Input id="dueDay" name="dueDay" type="number" inputMode="numeric" min={1} max={31} aria-label="Due day of the month" defaultValue={obligation?.dueRule?.type === "FIXED_DAY" ? obligation.dueRule.day : ""} placeholder="10" className="h-11 w-24 md:h-9" {...inv("dueDay")} />
                  ) : (
                    <Input id="dueAfter" name="dueAfter" type="number" inputMode="numeric" min={0} max={60} aria-label="Days after the statement" defaultValue={obligation?.dueRule?.type === "AFTER_STATEMENT" ? obligation.dueRule.days : 21} className="h-11 w-24 md:h-9" {...inv("dueAfter")} />
                  )}
                </div>
                <FieldError id="dueDay-error" message={errors.dueDay ?? errors.dueAfter} />
              </div>
            </>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="recType">
                Repeats
                <RequiredMark />
              </Label>
              <div className="flex gap-2">
                <select id="recType" value={recType} onChange={(e) => setRecType(e.target.value as RecType)} className={selectClass}>
                  <option value="MONTHLY">Every month</option>
                  <option value="EVERY_N_MONTHS">Every few months…</option>
                  <option value="YEARLY">Every year</option>
                  <option value="ONCE">Just once</option>
                </select>
                {recType === "EVERY_N_MONTHS" && (
                  <Input
                    id="everyN"
                    name="everyN"
                    type="number"
                    inputMode="numeric"
                    min={2}
                    max={60}
                    aria-label="Number of months"
                    defaultValue={obligation?.recurrence.type === "EVERY_N_MONTHS" ? obligation.recurrence.n : 3}
                    className="h-11 w-20 md:h-9"
                    {...inv("everyN")}
                  />
                )}
              </div>
              <FieldError id="everyN-error" message={errors.everyN} />
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="startDate">
              {isCard ? "Track from" : "Next due date"}
              <RequiredMark />
            </Label>
            <Input id="startDate" name="startDate" type="date" defaultValue={obligation?.startDate ?? (isCard ? todayIso() : "")} aria-required="true" className="h-11 md:h-9" {...inv("startDate")} />
            <FieldError id="startDate-error" message={errors.startDate} />
            {!isCard && <p className="text-muted-foreground text-xs">The first one LifeVault should remind you about. Later dates follow from it.</p>}
          </div>
          {isLoan && (
            <>
              <div className="space-y-1">
                <Label htmlFor="totalInstallments">Number of payments</Label>
                <Input id="totalInstallments" name="totalInstallments" type="number" inputMode="numeric" min={0} max={600} defaultValue={obligation?.totalInstallments || ""} placeholder="60" className="h-11 md:h-9" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="installmentsPaidBefore">Already paid</Label>
                <Input id="installmentsPaidBefore" name="installmentsPaidBefore" type="number" inputMode="numeric" min={0} max={600} defaultValue={obligation?.installmentsPaidBefore || ""} placeholder="0" className="h-11 md:h-9" {...inv("installmentsPaidBefore")} />
                <FieldError id="installmentsPaidBefore-error" message={errors.installmentsPaidBefore} />
                <p className="text-muted-foreground text-xs">Payments made before you started using LifeVault.</p>
              </div>
            </>
          )}
          {recType !== "ONCE" && (
            <div className="space-y-1">
              <Label htmlFor="endDate">Ends on</Label>
              <Input id="endDate" name="endDate" type="date" defaultValue={obligation?.endDate} className="h-11 md:h-9" {...inv("endDate")} />
              <FieldError id="endDate-error" message={errors.endDate} />
            </div>
          )}
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="autoDebit" defaultChecked={obligation?.autoDebit} className={`${checkClass} mt-0.5`} />
            <span>
              Paid automatically (standing order or auto-debit)
              <span className="text-muted-foreground block text-xs">You&apos;ll be asked to confirm it went through instead of reminded to pay.</span>
            </span>
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reminders and links</CardTitle>
          <CardDescription>Reminders show on Home, in the calendar and in the daily notification.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="mb-2 text-sm font-medium">Remind me</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {OFFSET_CHOICES.map((o) => (
                <label key={o.days} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name={`offset-${o.days}`} defaultChecked={offsets.includes(o.days)} className={checkClass} /> {o.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1">
            <Label htmlFor="vaultRecordId">Linked document</Label>
            <select id="vaultRecordId" name="vaultRecordId" defaultValue={obligation?.vaultRecordId ?? ""} className={selectClass}>
              <option value="">None</option>
              {(records ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
            <p className="text-muted-foreground text-xs">E.g. the insurance policy, so renewals open it directly.</p>
          </div>
          {obligation && (
            <div className="space-y-1">
              <Label htmlFor="status">Status</Label>
              <select id="status" name="status" defaultValue={obligation.status} className={selectClass}>
                <option value="ACTIVE">Active</option>
                <option value="PAUSED">Paused (no reminders)</option>
                <option value="ENDED">Ended</option>
              </select>
            </div>
          )}
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" name="notes" rows={2} maxLength={5000} defaultValue={obligation?.notes} placeholder="Account number for payment, branch, how to pay…" />
          </div>
        </CardContent>
      </Card>

      {formError && (
        <p role="alert" className="text-destructive text-sm">
          {formError}
        </p>
      )}
      <div className="max-md:glass sticky bottom-[calc(4.5rem+max(0.75rem,env(safe-area-inset-bottom)))] z-30 flex gap-2 rounded-2xl border p-2 md:static md:rounded-none md:border-0 md:p-0">
        <Button type="submit" size="lg" className="h-12 flex-1 text-base sm:flex-none" disabled={!ready || busy}>
          {busy ? "Saving…" : obligation ? "Save changes" : "Save"}
        </Button>
        <Button type="button" variant="outline" size="lg" className="h-12" onClick={() => (clearDraft(), router.back())}>
          Cancel
        </Button>
      </div>
      {confirmDialog}
    </form>
  );
}
