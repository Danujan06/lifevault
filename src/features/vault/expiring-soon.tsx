"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { CATEGORY_META } from "@/lib/vault-meta";
import { useItems } from "@/features/purchases/api";
import { useVaultList } from "./api";
import { ExpiryBadge, expiryState } from "./expiry-badge";

/**
 * Documents and warranties that expire within 60 days, soonest first. Expired documents stay
 * until renewed; ended warranties drop off 30 days after they end (nothing left to do).
 */
export function ExpiringSoon() {
  const vault = useVaultList();
  const items = useItems();
  if (vault.isLoading || items.isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;

  const docs = (vault.data ?? []).flatMap((r) => {
    const s = expiryState(r.expiryDate);
    if (!s || s.days > 60) return [];
    const Icon = CATEGORY_META[r.category].icon;
    return [{ key: `d-${r.id}`, days: s.days, href: `/vault/${r.id}`, title: r.title, iso: r.expiryDate, Icon, label: "document" }];
  });
  const warranties = (items.data ?? []).flatMap((i) => {
    if (i.status === "CLAIMED" || i.status === "NONE" || i.daysLeft === null || i.daysLeft > 60 || i.daysLeft < -30) return [];
    return [
      { key: `w-${i.id}`, days: i.daysLeft, href: `/purchases/${i.invoiceId}#item-${i.id}`, title: `${i.itemName} warranty`, iso: i.warrantyExpiry, Icon: ShieldCheck, label: "warranty" },
    ];
  });
  const all = [...docs, ...warranties].sort((a, b) => a.days - b.days);

  if (!all.length) return <p className="text-muted-foreground text-sm">Nothing expires in the next 60 days.</p>;
  return (
    <ul className="divide-y" data-testid="expiring-list">
      {all.map(({ key, href, title, iso, Icon, label }) => (
        <li key={key}>
          <Link href={href} className="flex items-center gap-3 py-2" aria-label={`${title} (${label})`}>
            <Icon className="text-primary size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
            <ExpiryBadge iso={iso} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
