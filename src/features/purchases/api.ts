"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AttachmentDTO } from "@/server/vault/model";
import type { InvoiceDTO, PurchaseItemDTO } from "@/server/purchases/model";

export type { InvoiceDTO, PurchaseItemDTO };

export interface InvoiceDetail {
  invoice: InvoiceDTO;
  attachments: AttachmentDTO[];
  itemAttachments: Record<string, AttachmentDTO[]>;
}

export const purchaseKeys = {
  all: ["purchases"] as const,
  items: ["purchases", "items"] as const,
  invoice: (id: string) => ["purchases", "invoice", id] as const,
};

export function useItems() {
  return useQuery({ queryKey: purchaseKeys.items, queryFn: () => api<{ items: PurchaseItemDTO[] }>("/api/items").then((r) => r.items) });
}

export function useInvoice(id: string) {
  return useQuery({ queryKey: purchaseKeys.invoice(id), queryFn: () => api<InvoiceDetail>(`/api/invoices/${id}`) });
}

export function claimItem(id: string, claimedOn: string | null) {
  return api<{ item: PurchaseItemDTO }>(`/api/items/${id}/claim`, { method: "POST", body: { claimedOn } });
}
