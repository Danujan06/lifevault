import "server-only";
import { todayIso } from "@/lib/format";
import { getBlobStore } from "@/server/files";
import { getStore } from "@/server/store";
import { createPurchasesService, type PurchasesService } from "./service";

/** Purchases service for "today" in Sri Lanka. */
export async function purchases(): Promise<PurchasesService> {
  return createPurchasesService({ store: await getStore(), blobs: getBlobStore(), today: todayIso() });
}
