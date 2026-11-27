"use client";

import { CreditCard, FileText, ShoppingBag, StickyNote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const OPTIONS = [
  { label: "Document", hint: "ID, policy, licence…", icon: FileText, phase: 2 },
  { label: "Payment", hint: "Bill, loan, card, renewal", icon: CreditCard, phase: 3 },
  { label: "Purchase", hint: "Receipt and warranty", icon: ShoppingBag, phase: 4 },
  { label: "Memo", hint: "Anything else, with a date", icon: StickyNote, phase: 4 },
];

/** Quick Capture entry point. The flows themselves arrive in Phases 2–4. */
export function QuickCapture({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="pb-safe mx-auto max-w-lg rounded-t-2xl">
        <SheetHeader>
          <SheetTitle>Quick capture</SheetTitle>
          <SheetDescription>Snap or drop the proof first, fill in the rest later.</SheetDescription>
        </SheetHeader>
        <div className="grid grid-cols-2 gap-3 px-4 pb-6">
          {OPTIONS.map(({ label, hint, icon: Icon, phase }) => (
            <button
              key={label}
              type="button"
              disabled
              className="bg-muted/50 flex flex-col items-start gap-1 rounded-xl border p-4 text-left opacity-70"
            >
              <Icon className="text-primary size-5" aria-hidden />
              <span className="text-sm font-medium">{label}</span>
              <span className="text-muted-foreground text-xs">{hint}</span>
              <Badge variant="secondary" className="mt-1">
                Phase {phase}
              </Badge>
            </button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
