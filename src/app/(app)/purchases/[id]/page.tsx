import type { Metadata } from "next";
import { InvoiceDetail } from "@/features/purchases/invoice-detail";

export const metadata: Metadata = { title: "Purchase" };

export default async function InvoicePage({ params }: PageProps<"/purchases/[id]">) {
  const { id } = await params;
  return <InvoiceDetail id={id} />;
}
