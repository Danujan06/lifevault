"use client";

import { CreditCard, FileText, ShoppingBag, StickyNote } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const OPTIONS = [
  { label: "Document", hint: "ID, policy, licence…", icon: FileText, href: "/vault/new", phase: 2 },
  { label: "Payment", hint: "Bill, loan, card, renewal", icon: CreditCard, href: "/payments/new", phase: 3 },
  { label: "Purchase", hint: "Receipt and warranty", icon: ShoppingBag, href: null, phase: 4 },
  { label: "Memo", hint: "Anything else, with a date", icon: StickyNote, href: null, phase: 4 },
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
          {OPTIONS.map(({ label, hint, icon: Icon, href, phase }) =>
            href ? (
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
            ) : (
              <div key={label} aria-disabled className="bg-muted/50 flex flex-col items-start gap-1 rounded-xl border p-4 text-left opacity-70">
                <Icon className="text-primary size-5" aria-hidden />
                <span className="text-sm font-medium">{label}</span>
                <span className="text-muted-foreground text-xs">{hint}</span>
                <Badge variant="secondary" className="mt-1">
                  Phase {phase}
                </Badge>
              </div>
            ),
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
