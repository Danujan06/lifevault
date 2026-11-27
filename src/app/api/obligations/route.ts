import { NextResponse, type NextRequest } from "next/server";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { readJson, route } from "@/server/http";
import { payments } from "@/server/payments";
import { obligationInput } from "@/server/payments/model";

export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  return NextResponse.json({ obligations: await (await payments()).listObligations() });
});

export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const input = obligationInput.parse(await readJson(req));
  const created = await (await payments()).createObligation(input);
  await audit("obligation.create", auditContextFrom(req), { entityType: "obligation", entityId: created.id });
  return NextResponse.json({ obligation: created }, { status: 201 });
});
