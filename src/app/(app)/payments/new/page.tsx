import { ArrowLeft } from "@/components/icons";
import type { Metadata } from "next";
import Link from "next/link";
import { ObligationForm } from "@/features/payments/obligation-form";
import { OBLIGATION_TYPES, type ObligationType } from "@/lib/payment-meta";

export const metadata: Metadata = { title: "Add a payment" };

export default async function NewObligationPage({ searchParams }: PageProps<"/payments/new">) {
  const sp = await searchParams;
  const t = typeof sp.type === "string" ? sp.type.toUpperCase() : "";
  const type = (OBLIGATION_TYPES as readonly string[]).includes(t) ? (t as ObligationType) : undefined;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/payments" className="text-muted-foreground hidden items-center gap-1 text-sm md:inline-flex">
        <ArrowLeft className="size-4" /> Payments
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Add a payment</h1>
      <ObligationForm defaultType={type} />
    </div>
  );
}
