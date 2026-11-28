import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import type { drive_v3 } from "@googleapis/drive";
import { withRetry } from "@/server/google/retry";
import { BlobNotFoundError, type BlobStore } from "./blob-store";

const FOLDER_MIME = "application/vnd.google-apps.folder";

/**
 * Encrypted blobs in the app's own Drive folder ("LifeVault/Files"), named randomly as
 * <hex>.bin so Drive reveals nothing about the contents. The drive.file scope means the
 * app can only see files and folders it created itself.
 */
export class DriveBlobStore implements BlobStore {
  readonly kind = "drive" as const;
  private filesFolder: Promise<string> | null = null;

  constructor(
    private drive: drive_v3.Drive,
    private rootFolderId: string,
  ) {}

  private folder(): Promise<string> {
    this.filesFolder ??= this.findOrCreateFilesFolder().catch((err) => {
      this.filesFolder = null;
      throw err;
    });
    return this.filesFolder;
  }

  private async findOrCreateFilesFolder(): Promise<string> {
    const q = `'${this.rootFolderId}' in parents and name = 'Files' and mimeType = '${FOLDER_MIME}' and trashed = false`;
    const res = await withRetry(() => this.drive.files.list({ q, fields: "files(id)", pageSize: 1, spaces: "drive" }));
    const found = res.data.files?.[0]?.id;
    if (found) return found;
    const created = await withRetry(() =>
      this.drive.files.create({ requestBody: { name: "Files", mimeType: FOLDER_MIME, parents: [this.rootFolderId] }, fields: "id" }),
    );
    return created.data.id!;
  }

  async put(bytes: Buffer, as?: { name: string; mimeType: string }): Promise<string> {
    const parent = await this.folder();
    const name = as?.name ?? `${randomBytes(12).toString("hex")}.bin`;
    const mimeType = as?.mimeType ?? "application/octet-stream";
    const res = await withRetry(() =>
      this.drive.files.create({
        requestBody: { name, parents: [parent], mimeType },
        media: { mimeType, body: Readable.from(bytes) },
        fields: "id",
      }),
    );
    if (!res.data.id) throw new Error("Drive upload returned no id");
    return res.data.id;
  }

  async get(id: string): Promise<Buffer> {
    try {
      const res = await withRetry(() =>
        this.drive.files.get({ fileId: id, alt: "media", supportsAllDrives: false }, { responseType: "arraybuffer" }),
      );
      return Buffer.from(res.data as ArrayBuffer);
    } catch (err) {
      if ((err as { code?: number }).code === 404) throw new BlobNotFoundError();
      throw err;
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await withRetry(() => this.drive.files.update({ fileId: id, requestBody: { trashed: true } }));
    } catch (err) {
      if ((err as { code?: number }).code !== 404) throw err;
    }
  }
}
