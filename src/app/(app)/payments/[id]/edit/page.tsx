import type { Metadata } from "next";
import { EditObligation } from "@/features/payments/edit-obligation";

export const metadata: Metadata = { title: "Edit payment" };

export default async function EditObligationPage({ params }: PageProps<"/payments/[id]/edit">) {
  const { id } = await params;
  return <EditObligation id={id} />;
}
