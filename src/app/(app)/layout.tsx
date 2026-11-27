import { AppShell } from "@/components/shell/app-shell";
import { requirePage } from "@/server/auth/session";
import { env } from "@/server/env";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requirePage();
  return <AppShell idleMinutes={env().LV_PIN_IDLE_MINUTES}>{children}</AppShell>;
}
