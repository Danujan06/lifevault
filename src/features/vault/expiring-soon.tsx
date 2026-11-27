"use client";

import Link from "next/link";
import { CATEGORY_META } from "@/lib/vault-meta";
import { useVaultList } from "./api";
import { ExpiryBadge, expiryState } from "./expiry-badge";

/** Documents that expired or expire within 60 days, soonest first. Warranties join in Phase 4. */
export function ExpiringSoon() {
  const { data, isLoading } = useVaultList();
  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  const items = (data ?? [])
    .map((r) => ({ r, s: expiryState(r.expiryDate) }))
    .filter((x): x is { r: (typeof x)["r"]; s: NonNullable<(typeof x)["s"]> } => x.s !== null && x.s.days <= 60)
    .sort((a, b) => a.s.days - b.s.days);
  if (!items.length) return <p className="text-muted-foreground text-sm">Nothing expires in the next 60 days.</p>;
  return (
    <ul className="divide-y">
      {items.map(({ r }) => {
        const Icon = CATEGORY_META[r.category].icon;
        return (
          <li key={r.id}>
            <Link href={`/vault/${r.id}`} className="flex items-center gap-3 py-2">
              <Icon className="text-primary size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.title}</span>
              <ExpiryBadge iso={r.expiryDate} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
