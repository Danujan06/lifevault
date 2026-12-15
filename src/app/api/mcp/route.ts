import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { NextResponse, type NextRequest } from "next/server";
import { route } from "@/server/http";
import { mcpKeyMatches } from "@/server/mcp/key";
import { createMcpServer } from "@/server/mcp/server";
import { appOrigin } from "@/server/notifications";

/**
 * Remote MCP endpoint for Claude (custom connector). No session or PIN: Claude calls this from
 * Anthropic's servers, and the bearer key is the credential. Stateless, JSON responses.
 */
export const POST = route(async (req: NextRequest) => {
  if (!mcpKeyMatches(req.headers.get("authorization"))) {
    return NextResponse.json(
      { error: { code: "UNAUTHENTICATED", message: "Missing or wrong LifeVault key" } },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="lifevault"', "Cache-Control": "no-store" } },
    );
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = createMcpServer(appOrigin(req));
  await server.connect(transport);
  return transport.handleRequest(req);
});

// Stateless server: no SSE stream to open and no session to end.
const notAllowed = () =>
  new NextResponse(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
