import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Payments" };

export default function Page() {
  return (
    <>
      <PageHeader title="Payments" description="Bills, loans, cards and renewals." />
      <ComingSoon phase={3}>Recurring payments, credit card statement and due dates, installments and mark-paid history.</ComingSoon>
    </>
  );
}
