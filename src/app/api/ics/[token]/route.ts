import { NextResponse, type NextRequest } from "next/server";
import { todayIso } from "@/lib/format";
import { route } from "@/server/http";
import { appOrigin, minimalNotifications } from "@/server/notifications";
import { calendarFeed } from "@/server/notifications/feed";
import { tokenMatches } from "@/server/notifications/ics";
import { getSetting } from "@/server/settings";
import { getStore } from "@/server/store";

/**
 * The calendar feed for Outlook / iPhone Calendar. No session: the secret token in the URL is
 * the credential (only its hash is stored; rotate or turn off from Settings).
 * A token that matches the cached hash is confirmed with a fresh read, so a link turned off or
 * replaced stops working at once on every server instance. Anything else is refused from the
 * cache, so random requests can't make the app read Google Sheets.
 */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/ics/[token]">) => {
  const { token } = await ctx.params;
  const clean = token.replace(/\.ics$/, "");
  const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!tokenMatches(clean, await getSetting("ics_token_hash"))) return notFound();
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
