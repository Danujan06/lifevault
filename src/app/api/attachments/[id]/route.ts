import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { route } from "@/server/http";
import { vault } from "@/server/vault";

/**
 * Streams a decrypted attachment to the signed-in, unlocked owner.
 * ?download=1 forces a download; otherwise images and PDFs open inline.
 * Never cached; locked down by CSP so a crafted file can't run script on our origin.
 */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/attachments/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { meta, bytes } = await (await vault()).getAttachment(id);
  const download = req.nextUrl.searchParams.get("download") === "1";
  // Thumbnails load this URL too; only log explicit opens/downloads.
  if (req.nextUrl.searchParams.get("thumb") !== "1") {
    await audit("attachment.view", auditContextFrom(req), { entityType: "attachment", entityId: id });
  }
  const ascii = meta.filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": meta.contentType,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(meta.filename)}`,
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
      // Chrome's PDF viewer refuses to render sandboxed documents, so only images get the sandbox.
      "Content-Security-Policy":
        meta.contentType === "application/pdf"
          ? "default-src 'none'; object-src 'self'; plugin-types application/pdf; frame-ancestors 'self'"
          : "sandbox; default-src 'none'; frame-ancestors 'self'",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
});

export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/attachments/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  await (await vault()).deleteAttachment(id);
  await audit("attachment.delete", auditContextFrom(req), { entityType: "attachment", entityId: id });
  return NextResponse.json({ ok: true });
});
