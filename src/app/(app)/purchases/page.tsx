import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Purchases" };

export default function Page() {
  return (
    <>
      <PageHeader title="Purchases" description="Receipts, warranties and return windows." />
      <ComingSoon phase={4}>Invoices with several items, warranty progress bars and return-window reminders.</ComingSoon>
    </>
  );
}
