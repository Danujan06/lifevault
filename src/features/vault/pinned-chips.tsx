"use client";

import { Copy, Lock } from "@/components/icons";
import Link from "next/link";
import { usePinned, type PinnedFieldDTO } from "./api";
import { useSecret } from "./use-secret";

/** Dashboard quick-copy: one tap copies a pinned number (PIN asked first when the field requires it). */
export function PinnedChips() {
  const { data, isLoading } = usePinned();
  if (isLoading) return <p className="text-muted-foreground text-sm">Loading…</p>;
  if (!data?.length) {
    return (
      <p className="text-muted-foreground text-sm">
        Nothing pinned yet. Open a record in the <Link href="/vault" className="text-primary underline underline-offset-4">Vault</Link> and pin a number
        like your TIN or NIC for one-tap copy.
      </p>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {data.map((f) => (
        <PinnedChip key={f.id} field={f} />
      ))}
    </ul>
  );
}

function PinnedChip({ field }: { field: PinnedFieldDTO }) {
  const s = useSecret(field);
  return (
    <li>
      <button
        type="button"
        onClick={s.copy}
        className="bg-background hover:border-primary/40 active:bg-muted flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left"
        aria-label={`Copy ${field.label} (${field.recordTitle})`}
        data-testid="pinned-chip"
      >
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground truncate text-xs">
            {field.recordTitle} · {field.label}
          </p>
          <p className="truncate font-mono text-sm">{field.masked}</p>
        </div>
        {field.requirePin ? <Lock className="text-muted-foreground size-4" /> : <Copy className="text-primary size-4" />}
      </button>
      {s.dialog}
    </li>
  );
}
