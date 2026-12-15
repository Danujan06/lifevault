import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { NextResponse, type NextRequest } from "next/server";
import { todayIso } from "@/lib/format";
import { audit, auditContextFrom } from "@/server/audit";
import { route } from "@/server/http";
import { pushActivity } from "@/server/mcp/activity";
import { parseCategories } from "@/server/mcp/categories";
import { looksLikeMcpKey, mcpKeyExpired, mcpKeyMatches } from "@/server/mcp/key";
import { LIMITS, SlidingWindow, Throttle } from "@/server/mcp/limit";
import { createMcpServer } from "@/server/mcp/server";
import { appOrigin, minimalNotifications } from "@/server/notifications";
import { payments } from "@/server/payments";
import { getSetting, setSetting } from "@/server/settings";

const failures = new SlidingWindow();
const calls = new SlidingWindow();
const freshChecks = new SlidingWindow();
/** At most one audit row per minute for refused calls, so a flood can't fill the log or burn Sheets quota. */
const deniedAudit = new Throttle(60_000);
const limitedAudit = new Throttle(60_000);

const noStore = { "Cache-Control": "no-store" };

function unauthorized() {
  return NextResponse.json(
    { error: { code: "UNAUTHENTICATED", message: "Missing, wrong or expired LifeVault key" } },
    { status: 401, headers: { ...noStore, "WWW-Authenticate": 'Bearer realm="lifevault"' } },
  );
}

function turnedOff() {
  return NextResponse.json(
    { error: { code: "FORBIDDEN", message: "The Claude connector is turned off in LifeVault Settings." } },
    { status: 403, headers: noStore },
  );
}

function tooMany() {
  return NextResponse.json(
    { error: { code: "UNAVAILABLE", message: "Too many requests. Try again in a minute." } },
    { status: 429, headers: { ...noStore, "Retry-After": "60" } },
  );
}

/** How often "last used" is written: expiry counts in days, so per call would only cost Sheets quota. */
const LAST_USED_EVERY_MS = 5 * 60_000;

/**
 * Remote MCP endpoint for Claude (custom connector). No session or PIN: Claude calls this from
 * Anthropic's servers, and the bearer key is the credential. Stateless, JSON responses.
 * Order matters: the key's shape and the cached hash are checked before any Sheets read, and the
 * failure limits apply only to keys that don't match, so strangers' bad calls (even from the same
 * shared address as Claude) can never lock out the real key.
 */
export const POST = route(async (req: NextRequest) => {
  const ctx = auditContextFrom(req);
  const ip = ctx.ip || "unknown";
  const auth = req.headers.get("authorization");

  const blocked = () => failures.over(ip, LIMITS.failuresPerMinute) || failures.over("all", LIMITS.failuresPerMinuteAll);
  const limited = async () => {
    if (limitedAudit.ready()) await audit("mcp.limited", ctx, { detail: "failures" });
    return tooMany();
  };

  const refuse = async (why: string) => {
    failures.hit(ip, LIMITS.failuresPerMinute);
    failures.hit("all", LIMITS.failuresPerMinuteAll);
    if (deniedAudit.ready()) await audit("mcp.denied", ctx, { detail: why });
    return unauthorized();
  };

  if (!looksLikeMcpKey(auth)) return blocked() ? limited() : refuse("malformed");
  // Settings are cached for 30 s per server instance. A key that matches the cache is confirmed
  // with a fresh read, so Disconnect or a new key takes effect at once on every instance. A key
  // that doesn't match may have just been created elsewhere: check fresh, within a small budget,
  // so a flood of wrong keys can't turn into a flood of Sheets reads.
  const cachedMatch = mcpKeyMatches(auth, await getSetting("mcp_key_hash"));
  if (!cachedMatch) {
    if (blocked()) return limited();
    if (!freshChecks.hit("all", LIMITS.freshChecksPerMinute)) return refuse("wrong");
  }
  if (!mcpKeyMatches(auth, await getSetting("mcp_key_hash", { fresh: true }))) return refuse("wrong");

  // The fresh read above refreshed the cached settings, so these are current too.
  const createdAt = await getSetting("mcp_key_created_at");
  const lastUsedAt = await getSetting("mcp_last_used_at");
  if (mcpKeyExpired(createdAt, lastUsedAt)) {
    await setSetting("mcp_key_hash", "");
    await audit("mcp.key.expired", ctx);
    return unauthorized();
  }

  if (!calls.hit("key", LIMITS.callsPerMinute)) {
    if (limitedAudit.ready()) await audit("mcp.limited", ctx, { detail: "calls" });
    return tooMany();
  }

  // The switch on the Settings card. Read after the fresh key check, so it is current on every
  // instance: turning it off cuts Claude off at once, without throwing the key away.
  if ((await getSetting("mcp_off")) === "1") {
    if (deniedAudit.ready()) await audit("mcp.denied", ctx, { detail: "off" });
    return turnedOff();
  }

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = createMcpServer({
    origin: appOrigin(req),
    today: todayIso(),
    payments,
    minimal: minimalNotifications,
    categories: async () => parseCategories(await getSetting("mcp_categories")),
    onCall: async ({ tool, count, redactions, failed }) => {
      const at = new Date().toISOString();
      await audit(failed ? "mcp.failed" : "mcp.call", ctx, { entityType: "mcp_tool", entityId: tool, detail: `items=${count} masked=${redactions}` });
      if (redactions > 0) await audit("mcp.masked", ctx, { entityType: "mcp_tool", entityId: tool, detail: `masked=${redactions}` });
      if (!lastUsedAt || Date.parse(at) - Date.parse(lastUsedAt) >= LAST_USED_EVERY_MS) await setSetting("mcp_last_used_at", at);
      // Best effort: two calls at the same moment can drop one entry. The audit log keeps every call.
      await setSetting("mcp_activity", pushActivity(await getSetting("mcp_activity"), { at, tool, count, masked: redactions, failed: Boolean(failed) }));
    },
  });
  await server.connect(transport);
  return transport.handleRequest(req);
});

// Stateless server: no SSE stream to open and no session to end.
const notAllowed = () => new NextResponse(null, { status: 405, headers: { Allow: "POST", ...noStore } });
export const GET = notAllowed;
export const DELETE = notAllowed;
