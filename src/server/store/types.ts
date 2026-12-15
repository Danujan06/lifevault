/**
 * Storage abstraction. Every value is a string because that is what a spreadsheet cell holds;
 * typed parsing happens in each module's repository with zod.
 */

export const BASE_COLUMNS = ["id", "created_at", "updated_at", "deleted_at"] as const;

export type RawRow = Record<string, string>;

export interface StoredRow extends RawRow {
  id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string;
}

export interface ListOptions {
  includeDeleted?: boolean;
  /** Skip the read cache (Sheets caches each table for 30 s per server instance). */
  fresh?: boolean;
}

export interface Store {
  readonly kind: "memory" | "sheets";
  /** Creates missing tabs and columns. Safe to call repeatedly. */
  ensureSchema(): Promise<void>;
  list(table: string, opts?: ListOptions): Promise<StoredRow[]>;
  /** Loads several tables in one round trip (one Sheets batchGet). */
  batchList(tables: string[], opts?: ListOptions): Promise<Record<string, StoredRow[]>>;
  get(table: string, id: string): Promise<StoredRow | null>;
  insert(table: string, rows: RawRow[]): Promise<StoredRow[]>;
  /**
   * Patches one row. When `expectedUpdatedAt` is given and the row changed since
   * (e.g. a hand edit in the sheet), throws ConflictError instead of overwriting.
   */
  update(table: string, id: string, patch: RawRow, expectedUpdatedAt?: string): Promise<StoredRow>;
  softDelete(table: string, id: string): Promise<void>;
}

export class NotFoundError extends Error {
  constructor(table: string, id: string) {
    super(`Row not found in ${table}`);
    this.name = "NotFoundError";
    void id;
  }
}

export class ConflictError extends Error {
  constructor(table: string) {
    super(`Row in ${table} was changed elsewhere; reload and try again`);
    this.name = "ConflictError";
  }
}

export class UnknownTableError extends Error {
  constructor(table: string) {
    super(`Unknown table '${table}'`);
    this.name = "UnknownTableError";
  }
}
