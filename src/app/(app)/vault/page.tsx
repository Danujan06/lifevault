import type { Metadata } from "next";
import { ComingSoon, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Vault" };

export default function Page() {
  return (
    <>
      <PageHeader title="Vault" description="Documents and key numbers: NIC, passport, TIN, policies." />
      <ComingSoon phase={2}>Store documents with photos/PDFs and masked secure numbers you can copy in one tap.</ComingSoon>
    </>
  );
}
