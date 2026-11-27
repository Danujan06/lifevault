import "server-only";
import { keyring } from "@/server/crypto";
import { getBlobStore } from "@/server/files";
import { getStore } from "@/server/store";
import { createVaultService, type VaultService } from "./service";

export async function vault(): Promise<VaultService> {
  return createVaultService({ store: await getStore(), blobs: getBlobStore(), ring: keyring() });
}
