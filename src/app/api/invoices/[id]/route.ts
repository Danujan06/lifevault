import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { purchases } from "@/server/purchases";
import { invoiceInput } from "@/server/purchases/model";
import { OWNER_INVOICE, OWNER_ITEM } from "@/server/purchases/service";
import { vault } from "@/server/vault";

const updateBody = z.object({ invoice: invoiceInput, expectedUpdatedAt: z.string().optional() });

/** The invoice with its items, its receipts and each item's warranty-card files. */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/invoices/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const invoice = await (await purchases()).getInvoice(id);
  const v = await vault();
  const [attachments, itemFiles] = await Promise.all([
    v.listAttachments(OWNER_INVOICE, [id]),
    v.listAttachmentsWithOwner(OWNER_ITEM, invoice.items.map((i) => i.id)),
  ]);
  const itemAttachments: Record<string, typeof attachments> = Object.fromEntries(invoice.items.map((i) => [i.id, []]));
  for (const { ownerId, attachment } of itemFiles) itemAttachments[ownerId]?.push(attachment);
  return NextResponse.json({ invoice, attachments, itemAttachments });
});

export const PUT = route(async (req: NextRequest, ctx: RouteContext<"/api/invoices/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { invoice, expectedUpdatedAt } = updateBody.parse(await readJson(req));
  const updated = await (await purchases()).updateInvoice(id, invoice, expectedUpdatedAt);
  await audit("invoice.update", auditContextFrom(req), { entityType: "invoice", entityId: id, detail: `${updated.items.length} items` });
  return NextResponse.json({ invoice: updated });
});

export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/invoices/[id]">) => {
  await requireApi(req);
  const { id } = await ctx.params;
  const { attachmentIds } = await (await purchases()).deleteInvoice(id);
  const auditCtx = auditContextFrom(req);
  await audit("invoice.delete", auditCtx, { entityType: "invoice", entityId: id });
  for (const a of attachmentIds) await audit("attachment.delete", auditCtx, { entityType: "attachment", entityId: a, detail: "with invoice" });
  return NextResponse.json({ ok: true });
});
