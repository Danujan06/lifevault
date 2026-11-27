import type { Metadata } from "next";
import { DueDetail } from "@/features/payments/due-detail";

export const metadata: Metadata = { title: "Due" };

export default async function DuePage({ params }: PageProps<"/due/[id]">) {
  const { id } = await params;
  return <DueDetail id={id} />;
}
