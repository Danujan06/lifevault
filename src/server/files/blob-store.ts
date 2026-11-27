/** Where encrypted file bytes live. Callers never see storage-specific details. */
export interface BlobStore {
  readonly kind: "memory" | "drive";
  /** Stores bytes under a random name; returns an opaque id. */
  put(bytes: Buffer): Promise<string>;
  get(id: string): Promise<Buffer>;
  /** Moves to trash where the backend supports it (Drive keeps trash for 30 days). */
  remove(id: string): Promise<void>;
}

export class BlobNotFoundError extends Error {
  constructor() {
    super("File not found in storage");
    this.name = "BlobNotFoundError";
  }
}

export class MemoryBlobStore implements BlobStore {
  readonly kind = "memory" as const;
  private blobs = new Map<string, Buffer>();
  private n = 0;

  async put(bytes: Buffer): Promise<string> {
    const id = `mem-${++this.n}-${Date.now()}`;
    this.blobs.set(id, Buffer.from(bytes));
    return id;
  }

  async get(id: string): Promise<Buffer> {
    const b = this.blobs.get(id);
    if (!b) throw new BlobNotFoundError();
    return Buffer.from(b);
  }

  async remove(id: string): Promise<void> {
    this.blobs.delete(id);
  }

  reset(): void {
    this.blobs.clear();
  }
}
