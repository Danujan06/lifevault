import type { Metadata } from "next";
import { MemoList } from "@/features/memos/memo-list";

export const metadata: Metadata = { title: "Memos" };

export default function Page() {
  return <MemoList />;
}
