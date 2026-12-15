import { NextResponse, type NextRequest } from "next/server";
import { todayIso } from "@/lib/format";
import { route } from "@/server/http";
import { appOrigin, minimalNotifications } from "@/server/notifications";
import { calendarFeed } from "@/server/notifications/feed";
import { looksLikeIcsToken, tokenMatches } from "@/server/notifications/ics";
import { getSetting } from "@/server/settings";
import { getStore } from "@/server/store";

/**
 * The calendar feed for Outlook / iPhone Calendar. No session: the secret token in the URL is
 * the credential (only its hash is stored; rotate or turn off from Settings).
 * A token that matches the cached hash is confirmed with a fresh read, so a link turned off or
 * replaced stops working at once on every server instance. A well-formed token that doesn't
 * match may be a link just created on another instance: it gets a fresh check too, but only
 * FRESH_CHECKS_PER_MINUTE of those per instance, so random requests can't flood Google Sheets.
 */
const FRESH_CHECKS_PER_MINUTE = 20;
const freshChecks: number[] = [];

function freshCheckAllowed(now = Date.now()): boolean {
  while (freshChecks.length && now - freshChecks[0] >= 60_000) freshChecks.shift();
  if (freshChecks.length >= FRESH_CHECKS_PER_MINUTE) return false;
  freshChecks.push(now);
  return true;
}

export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/ics/[token]">) => {
  const { token } = await ctx.params;
  const clean = token.replace(/\.ics$/, "");
  const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!looksLikeIcsToken(clean)) return notFound();
  if (!tokenMatches(clean, await getSetting("ics_token_hash")) && !freshCheckAllowed()) return notFound();
  if (!tokenMatches(clean, await getSetting("ics_token_hash", { fresh: true }))) return notFound();
  const body = await calendarFeed(await getStore(), { today: todayIso(), origin: appOrigin(req), minimal: await minimalNotifications() });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="lifevault.ics"',
      "Cache-Control": "no-store, private",
      "X-Robots-Tag": "noindex",
    },
  });
});
