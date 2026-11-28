"use client";

import { CreditCard, FileText, ListTodo, ShoppingBag, StickyNote } from "@/components/icons";
import Link from "next/link";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const OPTIONS = [
  { label: "Document", hint: "ID, policy, licence…", icon: FileText, href: "/vault/new" },
  { label: "Payment", hint: "Bill, loan, card, renewal", icon: CreditCard, href: "/payments/new" },
  { label: "Purchase", hint: "Receipt and warranty", icon: ShoppingBag, href: "/purchases/new" },
  { label: "Memo", hint: "Anything else, with a date", icon: StickyNote, href: "/memos/new" },
  { label: "To-do", hint: "One-off or repeating reminder", icon: ListTodo, href: "/todos?new=1" },
];

/** Quick Capture: pick what you're adding; each form starts with the photo/PDF. */
export function QuickCapture({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="pb-safe mx-auto max-w-lg rounded-t-2xl">
        <SheetHeader>
          <SheetTitle>Quick capture</SheetTitle>
          <SheetDescription>Snap or drop the proof first, fill in the rest later.</SheetDescription>
        </SheetHeader>
        <div className="grid grid-cols-2 gap-3 px-4 pb-6">
          {OPTIONS.map(({ label, hint, icon: Icon, href }) => (
            <Link
              key={label}
              href={href}
              onClick={() => onOpenChange(false)}
              className="bg-card hover:border-primary/40 active:bg-muted flex flex-col items-start gap-1 rounded-xl border p-4 text-left"
            >
              <Icon className="text-primary size-5" aria-hidden />
              <span className="text-sm font-medium">{label}</span>
              <span className="text-muted-foreground text-xs">{hint}</span>
            </Link>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
