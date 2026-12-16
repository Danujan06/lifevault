"use client";

import { useQuery } from "@tanstack/react-query";
import type { FxView } from "@/app/api/fx/route";
import { api } from "@/lib/api";
import { rateOn } from "@/lib/fx";
import { formatMoney } from "@/lib/format";

export const fxKey = ["fx"] as const;

/** The exchange rates in use (Sampath Bank), shared by Settings and the "≈ LKR" hints. */
export function useFx(enabled = true) {
  return useQuery({ queryKey: fxKey, queryFn: () => api<FxView>("/api/fx"), staleTime: 10 * 60_000, enabled });
}

/** "≈ LKR 6,558.07" for an amount in another currency, at today's rate; null when not needed or unknown. */
export function useLkrEquivalent(amount: number, currency: string): string | null {
  const foreign = Boolean(currency) && currency !== "LKR" && amount > 0;
  const { data } = useFx(foreign);
  if (!foreign || !data?.enabled || !data.latest) return null;
  const rate = rateOn([data.latest], currency, data.latest.date, data.column);
  return rate ? `≈ ${formatMoney(Math.round(amount * rate * 100) / 100, "LKR")}` : null;
}

/** The hint itself, small and muted, after an amount. */
export function LkrHint({ amount, currency, className }: { amount: number; currency: string; className?: string }) {
  const text = useLkrEquivalent(amount, currency);
  return text ? <span className={className ?? "text-muted-foreground text-xs font-normal"}>{text}</span> : null;
}
