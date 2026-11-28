import { ArrowLeft } from "@/components/icons";
import type { Metadata } from "next";
import Link from "next/link";
import { InvoiceForm } from "@/features/purchases/invoice-form";

export const metadata: Metadata = { title: "Add a purchase" };

export default function NewPurchasePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/purchases" className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Purchases
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Add a purchase</h1>
      <InvoiceForm />
    </div>
  );
}
