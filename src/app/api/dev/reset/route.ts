import { NextResponse } from "next/server";
import { devLoginAllowed, env } from "@/server/env";
import { resetMemoryBlobs } from "@/server/files";
import { resetMemoryStore } from "@/server/store";

/** Wipes the in-memory store. Local dev / e2e only. */
export async function POST() {
  if (!devLoginAllowed() || env().LV_STORE !== "memory") return new NextResponse("Not found", { status: 404 });
  resetMemoryStore();
  resetMemoryBlobs();
  return NextResponse.json({ ok: true });
}
