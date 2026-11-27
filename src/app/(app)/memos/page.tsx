import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Memos" };

export default function Page() {
  return (
    <>
      <PageHeader title="Memos" description="Anything else worth remembering." />
      <ComingSoon phase={4}>Phone numbers, service history, measurements, one-off reminders.</ComingSoon>
    </>
  );
}
