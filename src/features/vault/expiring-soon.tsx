"use client";

import { ShieldCheck } from "@/components/icons";
import Link from "next/link";
import { CATEGORY_META } from "@/lib/vault-meta";
import { useItems } from "@/features/purchases/api";
import { useVaultList } from "./api";
import { ExpiryBadge, expiryState } from "./expiry-badge";

/**
 * Documents and warranties that expire within 60 days, soonest first. Expired documents stay
 * until renewed; ended warranties drop off 30 days after they end (nothing left to do).
 */
export interface ExpiringEntry {
  key: string;
  days: number;
  href: string;
  title: string;
  iso: string;
  Icon: React.ComponentType<{ className?: string }>;
  label: string;
}

/** Documents and warranties expiring within `withinDays`, soonest first. */
export function useExpiring(withinDays = 60): { isLoading: boolean; entries: ExpiringEntry[] } {
  const vault = useVaultList();
  const items = useItems();
  if (vault.isLoading || items.isLoading) return { isLoading: true, entries: [] };
  const docs = (vault.data ?? []).flatMap((r) => {
    const s = expiryState(r.expiryDate);
    if (!s || s.days > withinDays) return [];
    return [{ key: `d-${r.id}`, days: s.days, href: `/vault/${r.id}`, title: r.title, iso: r.expiryDate, Icon: CATEGORY_META[r.category].icon, label: "document" }];
  });
  const warranties = (items.data ?? []).flatMap((i) => {
    if (i.status === "CLAIMED" || i.status === "NONE" || i.daysLeft === null || i.daysLeft > withinDays || i.daysLeft < -30) return [];
    return [{ key: `w-${i.id}`, days: i.daysLeft, href: `/purchases/${i.invoiceId}#item-${i.id}`, title: `${i.itemName} warranty`, iso: i.warrantyExpiry, Icon: ShieldCheck, label: "warranty" }];
  });
  return { isLoading: false, entries: [...docs, ...warranties].sort((a, b) => a.days - b.days) };
}

/** A document or warranty end date, as a timeline row. */
export function ExpiringRow({ e }: { e: ExpiringEntry }) {
  const { href, title, iso, Icon, label } = e;
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 py-3" aria-label={`${title} (${label})`}>
        <div className="bg-primary/10 text-primary hidden size-9 shrink-0 items-center justify-center rounded-lg sm:flex">
          <Icon className="size-4" />
        </div>
        <Icon className="text-primary size-4 shrink-0 sm:hidden" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
        <ExpiryBadge iso={iso} />
      </Link>
    </li>
  );
}
