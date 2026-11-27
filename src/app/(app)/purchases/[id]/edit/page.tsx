import type { Metadata } from "next";
import { EditInvoice } from "@/features/purchases/edit-invoice";

export const metadata: Metadata = { title: "Edit purchase" };

export default async function EditInvoicePage({ params }: PageProps<"/purchases/[id]/edit">) {
  const { id } = await params;
  return <EditInvoice id={id} />;
}
