import { NextResponse } from "next/server";
import { devLoginAllowed, pushDryRun } from "@/server/env";
import { dryRunPushes } from "@/server/notifications";

/** Local dev / e2e only: what the dry-run push sender "sent". */
export async function GET() {
  if (!devLoginAllowed() || !pushDryRun()) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ pushes: dryRunPushes() });
}
