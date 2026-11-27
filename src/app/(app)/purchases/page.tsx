import type { Metadata } from "next";
import { PurchaseList } from "@/features/purchases/purchase-list";

export const metadata: Metadata = { title: "Purchases" };

export default function Page() {
  return <PurchaseList />;
}
