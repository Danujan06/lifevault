import { AppShell } from "@/components/shell/app-shell";
import { requirePage } from "@/server/auth/session";
import { headers } from "next/headers";
import { lockProfileFor } from "@/server/lock-settings";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requirePage();
  const lock = await lockProfileFor((await headers()).get("user-agent"));
  return (
    <AppShell idleMinutes={lock.idleMinutes} awaySeconds={lock.awaySeconds}>
      {children}
    </AppShell>
  );
}
