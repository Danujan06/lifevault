import type { Metadata } from "next";
import { VaultList } from "@/features/vault/vault-list";

export const metadata: Metadata = { title: "Vault" };

export default function VaultPage() {
  return <VaultList />;
}
