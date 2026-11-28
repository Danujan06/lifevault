import { useId } from "react";
import { cn } from "@/lib/utils";
import { NEON, TILE_BOTTOM, TILE_MID, TILE_TOP, WALLET } from "@/lib/wallet-mark";

/** App mark: a neon-blue wallet on a deep navy tile. Same drawing as the app icons (scripts/gen-icons.mjs). */
export function BrandMark({ className }: { className?: string }) {
  // Unique ids per copy: a gradient defined inside a hidden copy (the collapsed sidebar on a
  // phone) would otherwise blank out every visible one.
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <defs>
        <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={TILE_TOP} />
          <stop offset="1" stopColor={TILE_BOTTOM} />
        </linearGradient>
        <filter id={`${id}-glow`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.8" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width="100" height="100" rx="23" fill={`url(#${id}-tile)`} />
      <g stroke={NEON} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" filter={`url(#${id}-glow)`}>
        <path d={WALLET.back} fill="none" />
        <rect {...WALLET.front} fill={TILE_MID} />
        <line {...WALLET.slot} />
        <path d={WALLET.clasp} fill={TILE_MID} />
      </g>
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
