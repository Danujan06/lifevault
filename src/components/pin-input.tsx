"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Big numeric PIN field. `inputMode="numeric"` brings up the number pad on iPhone;
 * 16px+ text avoids Safari's zoom-on-focus.
 */
export const PinInput = forwardRef<HTMLInputElement, React.ComponentProps<"input">>(function PinInput(
  { className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      type="password"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      maxLength={6}
      className={cn(
        "border-input bg-background focus-visible:ring-ring/50 h-14 w-full rounded-xl border text-center font-mono text-2xl tracking-[0.5em] outline-none focus-visible:ring-[3px]",
        className,
      )}
      {...props}
      onChange={(e) => {
        e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
        props.onChange?.(e);
      }}
    />
  );
});
