import { cn } from "@/lib/utils";

/** App mark: a white keyhole on an indigo tile. Same drawing as the app icons (scripts/gen-icons.mjs). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="100" height="100" rx="23" fill="#3B47C4" />
      <circle cx="50" cy="42" r="13" fill="#fff" />
      <path d="M44 50 L40 72 Q40 75 43 75 L57 75 Q60 75 60 72 L56 50 Z" fill="#fff" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <BrandMark />
      <span className="text-lg font-semibold tracking-tight">LifeVault</span>
    </div>
  );
}
