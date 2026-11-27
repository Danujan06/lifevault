import "server-only";
import { todayIso } from "@/lib/format";
import { keyring } from "@/server/crypto";
import { getBlobStore } from "@/server/files";
import { getStore } from "@/server/store";
import { createMemosService, type MemosService } from "./service";

export async function memos(): Promise<MemosService> {
  return createMemosService({ store: await getStore(), blobs: getBlobStore(), ring: keyring(), today: todayIso() });
}
