import "server-only";
import { env } from "@/server/env";
import { driveClient } from "@/server/google/client";
import { MemoryBlobStore, type BlobStore } from "./blob-store";
import { DriveBlobStore } from "./drive-blob-store";

const g = globalThis as unknown as { __lvBlobs?: BlobStore };

export function getBlobStore(): BlobStore {
  if (!g.__lvBlobs) {
    const e = env();
    if (e.LV_STORE === "sheets") {
      if (!e.LV_DRIVE_FOLDER_ID) throw new Error("LV_DRIVE_FOLDER_ID is required for attachments");
      g.__lvBlobs = new DriveBlobStore(driveClient(), e.LV_DRIVE_FOLDER_ID);
    } else {
      g.__lvBlobs = new MemoryBlobStore();
    }
  }
  return g.__lvBlobs;
}

/** Dev/e2e only. */
export function resetMemoryBlobs(): void {
  if (g.__lvBlobs instanceof MemoryBlobStore) g.__lvBlobs.reset();
}
