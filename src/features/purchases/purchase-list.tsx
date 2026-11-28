"use client";

import { Paperclip, Plus, Search, ShoppingBag } from "@/components/icons";
import Link from "next/link";
import { useMemo, useState } from "react";
import { selectClass } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatIsoDate, formatMoney } from "@/lib/format";
import { normalise, matchesText } from "@/lib/text";
import { cn } from "@/lib/utils";
import { useItems, type PurchaseItemDTO } from "./api";
import { WarrantyBadge, WarrantyBar } from "./warranty-bits";

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "ACTIVE", label: "Active" },
  { key: "EXPIRING", label: "Expiring" },
  { key: "EXPIRED", label: "Expired" },
  { key: "CLAIMED", label: "Claimed" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

export function matchesItem(i: PurchaseItemDTO, filter: Filter, year: string, q: string): boolean {
  if (filter !== "ALL" && i.status !== filter) return false;
  if (year && i.purchaseDate.slice(0, 4) !== year) return false;
  return matchesText(normalise(q.trim()), [i.itemName, i.brand, i.model, i.store]);
}

/** The inventory: every item bought, filterable by warranty state, year and text. */
export function PurchaseList() {
  const { data, isLoading, error } = useItems();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [year, setYear] = useState("");
  const [q, setQ] = useState("");

  const years = useMemo(() => [...new Set((data ?? []).map((i) => i.purchaseDate.slice(0, 4)))].sort().reverse(), [data]);
  const shown = useMemo(() => (data ?? []).filter((i) => matchesItem(i, filter, year, q)), [data, filter, year, q]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of data ?? []) c[i.status] = (c[i.status] ?? 0) + 1;
    return c;
  }, [data]);
  const spent = useMemo(() => {
    const byCur = new Map<string, number>();
    for (const i of shown) if (i.price) byCur.set(i.currency, (byCur.get(i.currency) ?? 0) + Number(i.price));
    return [...byCur].map(([c, n]) => formatMoney(n, c)).join(" + ");
  }, [shown]);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Purchases</h1>
          <p className="text-muted-foreground mt-1 text-sm">Receipts, warranties and return windows.</p>
        </div>
        <Button asChild>
          <Link href="/purchases/new">
            <Plus />
            Add
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search item, brand, model, store"
            aria-label="Search purchases"
            className="h-11 pl-9 md:h-9"
          />
        </div>
        <select value={year} onChange={(e) => setYear(e.target.value)} className={cn(selectClass, "sm:w-40")} aria-label="Year bought">
          <option value="">Any year</option>
          {years.map((y) => (
            <option key={y} value={y}>
              Bought in {y}
            </option>
          ))}
        </select>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Filter by warranty">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "h-9 shrink-0 rounded-full border px-3 text-sm font-medium",
              filter === f.key ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground",
            )}
          >
            {f.label}
            {f.key !== "ALL" && counts[f.key] ? ` (${counts[f.key]})` : ""}
          </button>
        ))}
      </div>

      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
      {error && <p className="text-destructive text-sm">Couldn&apos;t load purchases. Try again.</p>}

      {data && data.length === 0 && (
        <div className="rounded-xl border border-dashed px-6 py-12 text-center">
          <ShoppingBag className="text-primary mx-auto mb-3 size-8" />
          <p className="font-medium">Add your first purchase</p>
          <p className="text-muted-foreground mt-1 text-sm">Snap the receipt of something with a warranty: a phone, a fridge, a laptop.</p>
          <Button asChild className="mt-4">
            <Link href="/purchases/new">
              <Plus />
              Add a purchase
            </Link>
          </Button>
        </div>
      )}

      {data && data.length > 0 && (
        <p className="text-muted-foreground text-xs" data-testid="purchase-summary">
          {shown.length} item{shown.length === 1 ? "" : "s"}
          {spent && ` · ${spent}`}
        </p>
      )}
      {data && data.length > 0 && shown.length === 0 && <p className="text-muted-foreground text-sm">Nothing matches.</p>}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((i) => (
          <li key={i.id}>
            <Link
              href={`/purchases/${i.invoiceId}#item-${i.id}`}
              className="bg-card hover:border-primary/40 flex h-full flex-col gap-1 rounded-xl border p-4 transition-colors"
              data-testid="item-card"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="truncate font-medium">{i.itemName}</p>
                <WarrantyBadge status={i.status} />
              </div>
              <p className="text-muted-foreground truncate text-sm">{[i.brand, i.model].filter(Boolean).join(" ") || i.store}</p>
              <p className="text-muted-foreground flex items-center gap-2 text-xs">
                <span className="truncate">
                  {i.store} · {formatIsoDate(i.purchaseDate)}
                  {i.price && ` · ${formatMoney(Number(i.price), i.currency)}`}
                </span>
                {i.attachmentCount > 0 && (
                  <span className="flex shrink-0 items-center gap-0.5">
                    <Paperclip className="size-3" />
                    {i.attachmentCount}
                  </span>
                )}
              </p>
              <WarrantyBar item={i} className="mt-auto pt-2" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
