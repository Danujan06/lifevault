"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { DueItemDTO, ObligationDTO, PaymentDTO } from "@/server/payments/model";
import type { TimelineItem } from "@/server/payments/service";

export type { DueItemDTO, ObligationDTO, PaymentDTO, TimelineItem };

export interface ObligationDetail {
  obligation: ObligationDTO;
  upcoming: TimelineItem[];
  history: TimelineItem[];
  payments: PaymentDTO[];
}

export interface DueDetail {
  item: TimelineItem;
  obligation: ObligationDTO | null;
  document: { id: string; title: string; expiryDate: string; issuer: string } | null;
  payments: PaymentDTO[];
  previous: DueItemDTO | null;
  purchase: {
    itemId: string;
    itemName: string;
    brand: string;
    model: string;
    invoiceId: string;
    store: string;
    purchaseDate: string;
    warrantyExpiry: string;
    claimedAt: string;
    returnDeadline: string;
  } | null;
  memo: { id: string; title: string; body: string } | null;
  task: { id: string; title: string; notes: string; repeat: string; startDate: string } | null;
  recentPayments: PaymentDTO[];
}

export const payKeys = {
  all: ["payments"] as const,
  list: ["payments", "list"] as const,
  detail: (id: string) => ["payments", "detail", id] as const,
  attention: ["payments", "attention"] as const,
  due: (id: string) => ["payments", "due", id] as const,
  range: (from: string, to: string) => ["payments", "range", from, to] as const,
};

export function useObligations() {
  return useQuery({ queryKey: payKeys.list, queryFn: () => api<{ obligations: ObligationDTO[] }>("/api/obligations").then((r) => r.obligations) });
}

export function useObligation(id: string) {
  return useQuery({ queryKey: payKeys.detail(id), queryFn: () => api<ObligationDetail>(`/api/obligations/${id}`) });
}

export function useAttention() {
  return useQuery({ queryKey: payKeys.attention, queryFn: () => api<{ attention: TimelineItem[] }>("/api/dashboard").then((r) => r.attention) });
}

export function useDue(id: string) {
  return useQuery({ queryKey: payKeys.due(id), queryFn: () => api<DueDetail>(`/api/due/${id}`) });
}

export function useDueRange(from: string, to: string) {
  return useQuery({
    queryKey: payKeys.range(from, to),
    queryFn: () => api<{ items: TimelineItem[] }>(`/api/due?from=${from}&to=${to}`).then((r) => r.items),
  });
}

export type DueAction =
  | { action: "pay"; paidOn: string; amount: string; note: string; acknowledgeWarnings?: boolean }
  | { action: "done" }
  | { action: "skip" }
  | { action: "snooze"; until: string }
  | { action: "reopen" };

export function dueAction<T = unknown>(id: string, body: DueAction) {
  return api<T>(`/api/due/${id}`, { method: "POST", body });
}
