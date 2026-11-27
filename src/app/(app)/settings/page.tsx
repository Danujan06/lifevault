import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requirePage } from "@/server/auth/session";
import { env } from "@/server/env";
import { getStore } from "@/server/store";
import { SettingsClient } from "./settings-client";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { session } = await requirePage();
  const e = env();
  const store = await getStore();
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsClient
        email={session.email}
        storeKind={store.kind}
        idleMinutes={e.LV_PIN_IDLE_MINUTES}
        timezone={e.LV_TIMEZONE}
        currency={e.LV_CURRENCY}
      />
    </>
  );
}
