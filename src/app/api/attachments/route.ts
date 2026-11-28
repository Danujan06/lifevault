import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audit, auditContextFrom } from "@/server/audit";
import { requireApi } from "@/server/auth/session";
import { ApiError, route } from "@/server/http";
import { vault } from "@/server/vault";
import { ATTACHMENT_KINDS, MAX_UPLOAD_BYTES } from "@/server/vault/model";

const OWNER_TYPES = ["vault_record", "payment", "invoice", "purchase_item", "memo"] as const;

const meta = z.object({
  ownerType: z.enum(OWNER_TYPES),
  ownerId: z.string().uuid(),
  kind: z.enum(ATTACHMENT_KINDS).default("DOCUMENT"),
  /** The user's choice on upload; anything but an explicit "false" is encrypted. */
  encrypt: z.enum(["true", "false"]).default("true"),
});

const listQuery = z.object({ ownerType: z.enum(OWNER_TYPES), ownerId: z.string().uuid() });

/** GET ?ownerType=payment&ownerId=<id> -> that owner's attachments (metadata only). */
export const GET = route(async (req: NextRequest) => {
  await requireApi(req);
  const q = listQuery.parse({ ownerType: req.nextUrl.searchParams.get("ownerType"), ownerId: req.nextUrl.searchParams.get("ownerId") });
  return NextResponse.json({ attachments: await (await vault()).listAttachments(q.ownerType, [q.ownerId]) });
});

/** multipart/form-data: file, ownerType, ownerId, kind */
export const POST = route(async (req: NextRequest) => {
  await requireApi(req);
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) throw new ApiError(413, "TOO_LARGE", "Files must be 4 MB or smaller");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(400, "BAD_REQUEST", "Expected a file upload");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "BAD_REQUEST", "No file in the upload");
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, "TOO_LARGE", "Files must be 4 MB or smaller");
  const { ownerType, ownerId, kind, encrypt } = meta.parse({
    ownerType: form.get("ownerType"),
    ownerId: form.get("ownerId"),
    kind: form.get("kind") ?? undefined,
    encrypt: form.get("encrypt") ?? undefined,
  });

  const attachment = await (await vault()).addAttachment({
    ownerType,
    ownerId,
    kind,
    filename: file.name || "file",
    bytes: Buffer.from(await file.arrayBuffer()),
    encrypt: encrypt === "true",
  });
  await audit("attachment.upload", auditContextFrom(req), {
    entityType: "attachment",
    entityId: attachment.id,
    detail: attachment.encrypted ? "encrypted" : "readable",
  });
  return NextResponse.json({ attachment }, { status: 201 });
});
