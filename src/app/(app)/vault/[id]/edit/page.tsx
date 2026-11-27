import type { Metadata } from "next";
import { EditRecord } from "@/features/vault/edit-record";

export const metadata: Metadata = { title: "Edit" };

export default async function EditVaultRecordPage({ params }: PageProps<"/vault/[id]/edit">) {
  const { id } = await params;
  return <EditRecord id={id} />;
}
