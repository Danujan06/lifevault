import { NextResponse } from "next/server";

/** Public liveness check. Deliberately reveals nothing about configuration or data. */
export function GET() {
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
