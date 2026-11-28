import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { todayIso } from "@/lib/format";
import { audit, auditContextFrom } from "@/server/audit";
import { env } from "@/server/env";
import { driveClient } from "@/server/google/client";
import { backupSpreadsheet } from "@/server/google/backup";
import { jsonError, route } from "@/server/http";
import { notifications, appOrigin } from "@/server/notifications";
import { setSetting } from "@/server/settings";
import { getStore } from "@/server/store";

export const maxDuration = 60;

function authorised(req: NextRequest): boolean {
  const secret = env().CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  if (!secret) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Daily job, called by Vercel Cron at 02:30 UTC (08:00 in Sri Lanka) with
 * `Authorization: Bearer $CRON_SECRET`. Safe to call more than once a day: the digest and
 * the Sunday backup each run at most once per date.
 */
export const GET = route(async (req: NextRequest) => {
  if (!env().CRON_SECRET) return jsonError(503, "INTERNAL", "CRON_SECRET is not configured");
  if (!authorised(req)) {
    await audit("cron.denied", auditContextFrom(req));
    return jsonError(401, "UNAUTHENTICATED", "Not allowed");
  }
  const today = todayIso();
  const svc = await notifications(appOrigin(req));
  const digest = await svc.runDaily();
  await setSetting("materialised_on", today);

  let backup: "skipped" | "done" | "already" | "failed" = "skipped";
  const isSunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
  const e = env();
  if (isSunday && (await getStore()).kind === "sheets" && e.LV_SPREADSHEET_ID && e.LV_DRIVE_FOLDER_ID) {
    if (await svc.claimOnce(`${today}:backup`, "backup")) {
      try {
        const r = await backupSpreadsheet(driveClient(), e.LV_SPREADSHEET_ID, e.LV_DRIVE_FOLDER_ID, today);
        backup = "done";
        await audit("backup.weekly", auditContextFrom(req), { detail: `trashed ${r.trashed} old` });
      } catch (err) {
        backup = "failed";
        console.error(`weekly backup failed: ${(err as Error)?.name ?? "error"}`);
        await audit("backup.failed", auditContextFrom(req));
      }
    } else backup = "already";
  }

  await audit("cron.daily", auditContextFrom(req), { detail: `${digest.status} items=${digest.itemCount} sent=${digest.sent} backup=${backup}` });
  return NextResponse.json({ today, digest, backup }, { headers: { "Cache-Control": "no-store" } });
});
