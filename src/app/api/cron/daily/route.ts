import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { todayIso } from "@/lib/format";
import { audit, auditContextFrom } from "@/server/audit";
import { env } from "@/server/env";
import { refreshFx } from "@/server/fx";
import { driveClient } from "@/server/google/client";
import { backupSpreadsheet } from "@/server/google/backup";
import { diffDays } from "@/server/reminders/dates";
import { jsonError, route } from "@/server/http";
import { notifications, appOrigin } from "@/server/notifications";
import { setSetting } from "@/server/settings";
import { getStore } from "@/server/store";
import { tasks } from "@/server/tasks";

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
 * the backup each run at most once per date. The backup runs on Sundays, and on any later day
 * when the last successful one is more than a week old, so a failed backup is retried the next
 * day (or the same day, if the job is called again) instead of waiting a week.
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
  // One-off to-dos done 3+ days ago are deleted (the list already hides them).
  let tasksPurged = 0;
  try {
    tasksPurged = await (await tasks()).purgeFinished();
  } catch (err) {
    console.error(`to-do cleanup failed: ${(err as Error)?.name ?? "error"}`);
  }

  // Sampath's exchange rates, so spending converts at the day's rate even on days the app isn't opened.
  let fx: "ok" | "failed" | "off" = "off";
  if (env().LV_CURRENCY === "LKR") {
    try {
      fx = (await refreshFx(today)).lastError ? "failed" : "ok";
    } catch (err) {
      fx = "failed";
      console.error(`fx refresh failed: ${(err as Error)?.name ?? "error"}`);
    }
  }

  let backup: "skipped" | "done" | "already" | "failed" = "skipped";
  const isSunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
  const e = env();
  if ((await getStore()).kind === "sheets" && e.LV_SPREADSHEET_ID && e.LV_DRIVE_FOLDER_ID && (isSunday || (await backupOverdue(svc, today)))) {
    if (await svc.claimOnce(`${today}:backup`, "backup")) {
      try {
        const r = await backupSpreadsheet(driveClient(), e.LV_SPREADSHEET_ID, e.LV_DRIVE_FOLDER_ID, today);
        backup = "done";
        await svc.completeClaim(`${today}:backup`, "backup");
        await audit("backup.weekly", auditContextFrom(req), { detail: `trashed ${r.trashed} old` });
      } catch (err) {
        backup = "failed";
        console.error(`weekly backup failed: ${(err as Error)?.name ?? "error"}`);
        await svc.failClaim(`${today}:backup`, "backup");
        await audit("backup.failed", auditContextFrom(req));
      }
    } else backup = "already";
  }

  await audit("cron.daily", auditContextFrom(req), { detail: `${digest.status} items=${digest.itemCount} sent=${digest.sent} backup=${backup} tasksPurged=${tasksPurged} fx=${fx}` });
  return NextResponse.json({ today, digest, backup, tasksPurged, fx }, { headers: { "Cache-Control": "no-store" } });
});

/** No successful backup in the last 7 days (a Sunday backup failed or was missed). */
async function backupOverdue(svc: { lastSuccess(channel: string): Promise<string | null> }, today: string): Promise<boolean> {
  const last = await svc.lastSuccess("backup");
  return !last || diffDays(last, today) > 7;
}
