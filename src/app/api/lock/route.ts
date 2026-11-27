import { NextResponse } from "next/server";
import { clearUnlock } from "@/server/auth/session";

/** Locks this device. No auth needed: locking is always safe. */
export async function POST() {
  const res = NextResponse.json({ ok: true });
  clearUnlock(res);
  return res;
}
