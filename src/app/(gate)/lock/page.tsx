import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listPasskeys } from "@/server/auth/passkeys";
import { requirePage } from "@/server/auth/session";
import { safeNext } from "@/server/auth/tokens";
import { UnlockForm } from "./unlock-form";

export const metadata: Metadata = { title: "Locked" };

export default async function LockPage({ searchParams }: PageProps<"/lock">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : undefined);
  const state = await requirePage({ unlocked: false });
  if (!state.pinSet) redirect("/setup-pin");
  if (state.unlocked) redirect(next);
  const faceId = (await listPasskeys()).length > 0;
  return <UnlockForm next={next} email={state.session.email} faceId={faceId} />;
}
