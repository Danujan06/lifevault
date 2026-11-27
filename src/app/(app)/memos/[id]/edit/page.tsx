import type { Metadata } from "next";
import { EditMemo } from "@/features/memos/edit-memo";

export const metadata: Metadata = { title: "Edit memo" };

export default async function EditMemoPage({ params }: PageProps<"/memos/[id]/edit">) {
  const { id } = await params;
  return <EditMemo id={id} />;
}
