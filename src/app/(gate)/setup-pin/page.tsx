import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePage } from "@/server/auth/session";
import { SetupPinForm } from "./setup-pin-form";

export const metadata: Metadata = { title: "Set your PIN" };

export default async function SetupPinPage() {
  const state = await requirePage({ unlocked: false });
  if (state.pinSet) redirect(state.unlocked ? "/" : "/lock");
  return <SetupPinForm />;
}
