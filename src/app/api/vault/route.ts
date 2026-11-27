import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { syncVaultExpiry } from "@/server/payments";
import { vault } from "@/server/vault";
import { createRecordInput } from "@/server/vault/model";

export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ records: await (await vault()).listRecords() });
});

export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const { record, fields } = createRecordInput.parse(await readJson(req));
  const created = await (await vault()).createRecord(record, fields);
  await syncVaultExpiry(created.id);
  await audit("vault.create", auditContextFrom(req), { entityType: "vault_record", entityId: created.id });
  return NextResponse.json({ record: created }, { status: 201 });
});
