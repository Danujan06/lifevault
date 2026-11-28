"use client";

import { KeyRound, Paperclip, Pin, Plus, Search } from "@/components/icons";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATEGORIES, CATEGORY_META, type Category } from "@/lib/vault-meta";
import { normalise, matchesText } from "@/lib/text";
import { cn } from "@/lib/utils";
import { useVaultList } from "./api";
import { ExpiryBadge } from "./expiry-badge";

export function VaultList() {
  const { data, isLoading, error } = useVaultList();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | "ALL">("ALL");

  const filtered = useMemo(() => {
    const needle = normalise(q.trim());
    return (data ?? []).filter((r) => (cat === "ALL" || r.category === cat) && matchesText(needle, [r.title, r.issuer, r.notes, ...r.tags]));
  }, [data, q, cat]);

  const used = new Set((data ?? []).map((r) => r.category));

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Vault</h1>
          <p className="text-muted-foreground mt-1 text-sm">Documents and key numbers.</p>
        </div>
        <Button asChild>
          <Link href="/vault/new">
            <Plus />
            Add
          </Link>
        </Button>
      </div>

      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search titles, issuers, notes, tags"
          aria-label="Search the vault"
          className="h-11 pl-9 md:h-9"
        />
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Filter by category">
        {(["ALL", ...CATEGORIES.filter((c) => used.has(c))] as const).map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={cat === c}
            onClick={() => setCat(c)}
            className={cn(
              "h-9 shrink-0 rounded-full border px-3 text-sm font-medium",
              cat === c ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground",
            )}
          >
            {c === "ALL" ? "All" : CATEGORY_META[c].label}
          </button>
        ))}
      </div>

      {isLoading && <p className="text-muted-foreground text-sm">Loading…</p>}
      {error && <p className="text-destructive text-sm">Couldn&apos;t load the vault. Try again.</p>}

      {data && data.length === 0 && (
        <div className="rounded-xl border border-dashed px-6 py-12 text-center">
          <KeyRound className="text-primary mx-auto mb-3 size-8" />
          <p className="font-medium">Your vault is empty</p>
          <p className="text-muted-foreground mt-1 text-sm">Start with something you look up often: NIC, TIN or a policy number.</p>
          <Button asChild className="mt-4">
            <Link href="/vault/new">
              <Plus />
              Add your first document
            </Link>
          </Button>
        </div>
      )}

      {data && data.length > 0 && filtered.length === 0 && <p className="text-muted-foreground text-sm">Nothing matches.</p>}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((r) => {
          const Icon = CATEGORY_META[r.category].icon;
          return (
            <li key={r.id}>
              <Link href={`/vault/${r.id}`} className="bg-card hover:border-primary/40 flex h-full gap-3 rounded-xl border p-4 transition-colors" data-testid="vault-card">
                <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
                  <Icon className="size-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{r.title}</span>
                    {r.pinned && <Pin className="text-muted-foreground size-3 shrink-0" aria-label="Pinned" />}
                  </p>
                  <p className="text-muted-foreground truncate text-sm">{r.issuer || CATEGORY_META[r.category].label}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <ExpiryBadge iso={r.expiryDate} />
                    {r.fieldCount > 0 && <span className="text-muted-foreground text-xs">{r.fieldCount} secure</span>}
                    {r.attachmentCount > 0 && (
                      <span className="text-muted-foreground flex items-center gap-0.5 text-xs">
                        <Paperclip className="size-3" />
                        {r.attachmentCount}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
