import type { Metadata } from "next";
import { RecordDetail } from "@/features/vault/record-detail";

export const metadata: Metadata = { title: "Vault" };

export default async function VaultRecordPage({ params }: PageProps<"/vault/[id]">) {
  const { id } = await params;
  return <RecordDetail id={id} />;
}
