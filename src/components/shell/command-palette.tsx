"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CreditCard, FileText, KeyRound, ListTodo, Loader2, Search, Settings, ShoppingBag, StickyNote, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Hit {
  module: "vault" | "payments" | "purchases" | "memos" | "todos";
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

interface Entry {
  key: string;
  label: string;
  hint?: string;
  href: string;
  icon: LucideIcon;
  group: string;
}

const MODULE: Record<Hit["module"], { label: string; icon: LucideIcon }> = {
  vault: { label: "Vault", icon: KeyRound },
  payments: { label: "Payments", icon: CreditCard },
  purchases: { label: "Purchases", icon: ShoppingBag },
  memos: { label: "Memos", icon: StickyNote },
  todos: { label: "To-dos", icon: ListTodo },
};

const ACTIONS: Entry[] = [
  { key: "new-doc", label: "New document", href: "/vault/new", icon: FileText, group: "Add" },
  { key: "new-pay", label: "New payment", href: "/payments/new", icon: CreditCard, group: "Add" },
  { key: "new-buy", label: "New purchase", href: "/purchases/new", icon: ShoppingBag, group: "Add" },
  { key: "new-memo", label: "New memo", href: "/memos/new", icon: StickyNote, group: "Add" },
  { key: "new-todo", label: "New to-do", href: "/todos?new=1", icon: ListTodo, group: "Add" },
  { key: "go-cal", label: "Calendar", href: "/calendar", icon: CalendarDays, group: "Go to" },
  { key: "go-set", label: "Settings", href: "/settings", icon: Settings, group: "Go to" },
];

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Global search + quick add. Ctrl+K / ⌘K on desktop, the search icon on iPhone. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const term = useDebounced(q.trim(), 200);

  const { data, isFetching } = useQuery({
    queryKey: ["search", term],
    queryFn: () => api<{ hits: Hit[] }>(`/api/search?q=${encodeURIComponent(term)}`).then((r) => r.hits),
    enabled: open && term.length >= 2,
    staleTime: 10_000,
  });

  const entries: Entry[] = useMemo(() => {
    if (q.trim().length < 2) return ACTIONS;
    const needle = q.trim().toLowerCase();
    const hits = (data ?? []).map((h) => ({ key: `${h.module}-${h.id}`, label: h.title, hint: h.subtitle, href: h.href, icon: MODULE[h.module].icon, group: MODULE[h.module].label }));
    return [...hits, ...ACTIONS.filter((a) => a.label.toLowerCase().includes(needle))];
  }, [q, data]);

  function go(e: Entry | undefined) {
    if (!e) return;
    onOpenChange(false);
    setQ("");
    router.push(e.href);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setQ("");
      }}
    >
      <DialogContent className="top-[10%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg" showCloseButton={false}>
        <DialogTitle className="sr-only">Search LifeVault</DialogTitle>
        <DialogDescription className="sr-only">Search documents, payments, purchases and memos, or add something new.</DialogDescription>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="text-muted-foreground size-4 shrink-0" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, entries.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(entries[active]);
              }
            }}
            placeholder="Search everything, or type to add…"
            aria-label="Search everything"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            className="h-12 w-full bg-transparent text-base outline-none"
          />
          {isFetching && <Loader2 className="text-muted-foreground size-4 animate-spin" />}
        </div>
        <ul id="palette-results" role="listbox" className="max-h-[60vh] overflow-y-auto py-2">
          {q.trim().length >= 2 && !isFetching && data && data.length === 0 && <li className="text-muted-foreground px-4 py-2 text-sm">No matches for &ldquo;{q.trim()}&rdquo;.</li>}
          {entries.map((e, i) => {
            const Icon = e.icon;
            const header = i === 0 || entries[i - 1].group !== e.group;
            return (
              <li key={e.key} role="presentation">
                {header && <p className="text-muted-foreground px-4 pt-2 pb-1 text-xs font-medium">{e.group}</p>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(e)}
                  className={cn("flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left text-sm", i === active && "bg-muted")}
                  data-testid="palette-item"
                >
                  <Icon className="text-primary size-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{e.label}</span>
                    {e.hint && <span className="text-muted-foreground block truncate text-xs">{e.hint}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="text-muted-foreground hidden border-t px-4 py-2 text-xs md:block">↑↓ to move · Enter to open · Esc to close</p>
      </DialogContent>
    </Dialog>
  );
}

/** Opens the palette with Ctrl+K / ⌘K anywhere in the app. */
export function usePaletteShortcut(setOpen: (fn: (o: boolean) => boolean) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
}
