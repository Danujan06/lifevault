import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { NextResponse, type NextRequest } from "next/server";
import { todayIso } from "@/lib/format";
import { audit, auditContextFrom } from "@/server/audit";
import { route } from "@/server/http";
import { mcpKeyMatches } from "@/server/mcp/key";
import { createMcpServer } from "@/server/mcp/server";
import { appOrigin, minimalNotifications } from "@/server/notifications";
import { payments } from "@/server/payments";
import { getSetting, setSetting } from "@/server/settings";

/**
 * Remote MCP endpoint for Claude (custom connector). No session or PIN: Claude calls this from
 * Anthropic's servers, and the bearer key is the credential. Stateless, JSON responses.
 * Every tool call is audit-logged (tool name and counts only, never content).
 */
export const POST = route(async (req: NextRequest) => {
  const ctx = auditContextFrom(req);
  if (!mcpKeyMatches(req.headers.get("authorization"), await getSetting("mcp_key_hash"))) {
    await audit("mcp.denied", ctx);
    return NextResponse.json(
      { error: { code: "UNAUTHENTICATED", message: "Missing or wrong LifeVault key" } },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="lifevault"', "Cache-Control": "no-store" } },
    );
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = createMcpServer({
    origin: appOrigin(req),
    today: todayIso(),
    payments,
    minimal: minimalNotifications,
    onCall: async ({ tool, count, redactions }) => {
      await audit("mcp.call", ctx, { entityType: "mcp_tool", entityId: tool, detail: `items=${count} masked=${redactions}` });
      if (redactions > 0) await audit("mcp.masked", ctx, { entityType: "mcp_tool", entityId: tool, detail: `masked=${redactions}` });
      await setSetting("mcp_last_used_at", new Date().toISOString());
    },
  });
  await server.connect(transport);
  return transport.handleRequest(req);
});

// Stateless server: no SSE stream to open and no session to end.
const notAllowed = () =>
  new NextResponse(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
