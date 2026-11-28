import { ArrowLeft } from "@/components/icons";
import type { Metadata } from "next";
import Link from "next/link";
import { RecordForm } from "@/features/vault/record-form";
import { CATEGORIES, type Category } from "@/lib/vault-meta";

export const metadata: Metadata = { title: "Add to Vault" };

export default async function NewVaultRecordPage({ searchParams }: PageProps<"/vault/new">) {
  const sp = await searchParams;
  const c = typeof sp.category === "string" ? sp.category.toUpperCase() : "";
  const category = (CATEGORIES as readonly string[]).includes(c) ? (c as Category) : undefined;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/vault" className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Vault
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Add a document</h1>
      <RecordForm mode="create" defaultCategory={category} />
    </div>
  );
}
