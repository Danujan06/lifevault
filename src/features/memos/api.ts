"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { MemoDTO } from "@/server/memos/model";
import type { AttachmentDTO } from "@/server/vault/model";

export type { MemoDTO };

export const memoKeys = {
  all: ["memos"] as const,
  list: ["memos", "list"] as const,
  detail: (id: string) => ["memos", "detail", id] as const,
};

export function useMemos() {
  return useQuery({ queryKey: memoKeys.list, queryFn: () => api<{ memos: MemoDTO[] }>("/api/memos").then((r) => r.memos) });
}

export function useMemoDetail(id: string) {
  return useQuery({ queryKey: memoKeys.detail(id), queryFn: () => api<{ memo: MemoDTO; attachments: AttachmentDTO[] }>(`/api/memos/${id}`) });
}
