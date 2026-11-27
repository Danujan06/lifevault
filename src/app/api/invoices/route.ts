import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { purchases } from "@/server/purchases";
import { invoiceInput } from "@/server/purchases/model";

export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ invoices: await (await purchases()).listInvoices() });
});

export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const input = invoiceInput.parse(await readJson(req));
  const created = await (await purchases()).createInvoice(input);
  await audit("invoice.create", auditContextFrom(req), { entityType: "invoice", entityId: created.id, detail: `${created.items.length} items` });
  return NextResponse.json({ invoice: created }, { status: 201 });
});
