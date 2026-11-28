import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { SpendingView } from "@/features/spending/spending-view";

export const metadata: Metadata = { title: "Spending" };

export default function SpendingPage() {
  return (
    <>
      <PageHeader title="Spending" description="What went out each month: payments you recorded and purchases." />
      <SpendingView />
    </>
  );
}
