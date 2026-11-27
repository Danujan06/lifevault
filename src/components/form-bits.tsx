import { cn } from "@/lib/utils";

/** Red asterisk after a required field's label. Hidden from screen readers (inputs carry aria-required). */
export function RequiredMark() {
  return (
    <span className="text-destructive ml-0.5" aria-hidden="true">
      *
    </span>
  );
}

export function RequiredLegend({ className }: { className?: string }) {
  return (
    <p className={cn("text-muted-foreground text-xs", className)}>
      <span className="text-destructive">*</span> Required
    </p>
  );
}

/** Inline message under a field; pair the input with aria-describedby={id}. */
export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-destructive text-xs">
      {message}
    </p>
  );
}

/** Native <select> styled like the inputs, including the red invalid state. */
export const selectClass =
  "border-input bg-background focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 h-11 w-full rounded-md border px-3 text-base outline-none focus-visible:ring-[3px] md:h-9 md:text-sm";
