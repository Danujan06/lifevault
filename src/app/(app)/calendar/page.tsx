import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Calendar" };

export default function Page() {
  return (
    <>
      <PageHeader title="Calendar" description="Everything due, by month." />
      <ComingSoon phase={3}>A month view of every bill, renewal, expiry and warranty date.</ComingSoon>
    </>
  );
}
