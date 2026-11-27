import type { Metadata } from "next";
import { ObligationDetail } from "@/features/payments/obligation-detail";

export const metadata: Metadata = { title: "Payments" };

export default async function ObligationPage({ params }: PageProps<"/payments/[id]">) {
  const { id } = await params;
  return <ObligationDetail id={id} />;
}
