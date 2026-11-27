import "server-only";
import { todayIso } from "@/lib/format";
import { getSetting, setSetting } from "@/server/settings";
import { getStore } from "@/server/store";
import { materialise } from "@/server/reminders/materialise";
import { createPaymentsService, type PaymentsService } from "./service";

/** Payments + timeline service for "today" in Sri Lanka, with the daily top-up already done. */
export async function payments(): Promise<PaymentsService> {
  const svc = createPaymentsService({ store: await getStore(), today: todayIso() });
  await svc.ensureFresh(
    () => getSetting("materialised_on"),
    (v) => setSetting("materialised_on", v),
  );
  return svc;
}

/** Re-syncs one vault record's expiry item after it was created, edited or deleted. */
export async function syncVaultExpiry(recordId: string): Promise<void> {
  await materialise(await getStore(), todayIso(), { sourceType: "VAULT_EXPIRY", sourceId: recordId });
}
