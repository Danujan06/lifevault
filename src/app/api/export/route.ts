import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { memos } from "@/server/memos";
import { payments } from "@/server/payments";
import { purchases } from "@/server/purchases";
import { getStore } from "@/server/store";
import { tasks } from "@/server/tasks";
import { vault } from "@/server/vault";
import { pinGate } from "@/server/vault/reveal";

const body = z.object({ pin: z.string().max(12), includeSecrets: z.boolean().default(false) });

/**
 * Everything, for a backup kept by the owner: records, memos, payments, purchases, to-dos, and
 * the list of attached files (the browser downloads each file and builds the ZIP itself, so no
 * response grows past the hosting limit). Always needs the PIN; secret numbers and secure notes
 * are included in plain text only when asked for. Wrong PINs count towards the lockout.
 */
export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const { pin, includeSecrets } = body.parse(await readJson(req));
  const denied = await pinGate(req, true, pin, "export", { missingPinMessage: "Enter your PIN to export" });
  if (denied) return denied;

  const [v, m, p, pu, t, store] = await Promise.all([vault(), memos(), payments(), purchases(), tasks(), getStore()]);
  const records = await v.listRecords();
  const fullRecords = await Promise.all(
    records.map(async (r) => {
      const { fields } = await v.getRecord(r.id);
      return {
        ...r,
        secureNotes: includeSecrets && r.hasSecureNotes ? await v.revealSecureNotes(r.id) : undefined,
        fields: await Promise.all(fields.map(async (f) => ({ ...f, value: includeSecrets ? await v.revealField(f.id) : undefined }))),
      };
    }),
  );
  const memoList = await m.listMemos();
  const fullMemos = await Promise.all(
    memoList.map(async (x) => ({ ...x, secureBody: includeSecrets && x.hasSecureBody ? await m.revealSecureBody(x.id) : undefined })),
  );
  const invoices = await pu.listInvoices();
  const paymentRows = (await store.list("payments")).map((r) => ({
    id: r.id,
    obligationId: r.obligation_id,
    dueItemId: r.due_item_id,
    paidOn: r.paid_on,
    amount: r.amount,
    currency: r.currency,
    note: r.note,
  }));

  const owners: [string, string[]][] = [
    ["vault_record", records.map((r) => r.id)],
    ["memo", memoList.map((x) => x.id)],
    ["payment", paymentRows.map((r) => r.id)],
    ["invoice", invoices.map((i) => i.id)],
    ["purchase_item", invoices.flatMap((i) => i.items.map((it) => it.id))],
  ];
  const files = (await Promise.all(owners.map(async ([type, ids]) => (await v.listAttachmentsWithOwner(type, ids)).map((a) => ({ ownerType: type, ...a })))))
    .flat()
    .map(({ ownerType, ownerId, attachment: a }) => ({ id: a.id, ownerType, ownerId, kind: a.kind, filename: a.filename, contentType: a.contentType, sizeBytes: a.sizeBytes, url: a.url }));

  await audit("data.export", auditContextFrom(req), { detail: includeSecrets ? "with secrets" : "without secrets" });
  return NextResponse.json(
    {
      exportedAt: new Date().toISOString(),
      includesSecrets: includeSecrets,
      vault: fullRecords,
      memos: fullMemos,
      obligations: await p.listObligations(),
      payments: paymentRows,
      purchases: invoices,
      todos: await t.listTasks(),
      files,
    },
    { headers: { "Cache-Control": "no-store, private" } },
  );
});
