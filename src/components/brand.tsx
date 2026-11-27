import { cn } from "@/lib/utils";

/** App mark: a rounded vault door. Pure SVG so it works offline and in every theme. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="64" height="64" rx="16" className="fill-primary" />
      <circle cx="32" cy="32" r="17" fill="none" strokeWidth="4" className="stroke-primary-foreground" />
      <circle cx="32" cy="32" r="5" className="fill-primary-foreground" />
      <path d="M32 15v8M32 41v8M15 32h8M41 32h8" strokeWidth="4" strokeLinecap="round" className="stroke-primary-foreground" />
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
