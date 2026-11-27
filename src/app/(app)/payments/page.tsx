import type { Metadata } from "next";
import { ObligationList } from "@/features/payments/obligation-list";

export const metadata: Metadata = { title: "Payments" };

export default function PaymentsPage() {
  return <ObligationList />;
}
