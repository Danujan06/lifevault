import type { Metadata } from "next";
import { MemoDetail } from "@/features/memos/memo-detail";

export const metadata: Metadata = { title: "Memo" };

export default async function MemoPage({ params }: PageProps<"/memos/[id]">) {
  const { id } = await params;
  return <MemoDetail id={id} />;
}
