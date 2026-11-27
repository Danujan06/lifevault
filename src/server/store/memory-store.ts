import { isKnownTable, TABLES } from "./schema";
import { applyPatch, buildNewRow, laterThan } from "./rows";
import {
  ConflictError,
  NotFoundError,
  UnknownTableError,
  type ListOptions,
  type RawRow,
  type Store,
  type StoredRow,
} from "./types";

/** In-process store for local development, unit tests and Playwright. Data is lost on restart. */
export class MemoryStore implements Store {
  readonly kind = "memory" as const;
  private tables = new Map<string, StoredRow[]>();

  async ensureSchema(): Promise<void> {
    for (const t of TABLES) if (!this.tables.has(t)) this.tables.set(t, []);
  }

  private rows(table: string): StoredRow[] {
    if (!isKnownTable(table)) throw new UnknownTableError(table);
    let rows = this.tables.get(table);
    if (!rows) {
      rows = [];
      this.tables.set(table, rows);
    }
    return rows;
  }

  async list(table: string, opts: ListOptions = {}): Promise<StoredRow[]> {
    return this.rows(table)
      .filter((r) => opts.includeDeleted || !r.deleted_at)
      .map((r) => ({ ...r }));
  }

  async batchList(tables: string[], opts: ListOptions = {}): Promise<Record<string, StoredRow[]>> {
    const out: Record<string, StoredRow[]> = {};
    for (const t of tables) out[t] = await this.list(t, opts);
    return out;
  }

  async get(table: string, id: string): Promise<StoredRow | null> {
    const row = this.rows(table).find((r) => r.id === id);
    return row ? { ...row } : null;
  }

  async insert(table: string, input: RawRow[]): Promise<StoredRow[]> {
    const rows = this.rows(table);
    const created = input.map((r) => buildNewRow(table, r));
    rows.push(...created.map((r) => ({ ...r })));
    return created;
  }

  async update(table: string, id: string, patch: RawRow, expectedUpdatedAt?: string): Promise<StoredRow> {
    const rows = this.rows(table);
    const idx = rows.findIndex((r) => r.id === id);
    if (idx < 0) throw new NotFoundError(table, id);
    const current = rows[idx];
    if (expectedUpdatedAt !== undefined && current.updated_at !== expectedUpdatedAt) {
      throw new ConflictError(table);
    }
    const next = applyPatch(table, current, patch, laterThan(current.updated_at));
    rows[idx] = next;
    return { ...next };
  }

  async softDelete(table: string, id: string): Promise<void> {
    const current = await this.get(table, id);
    if (!current) throw new NotFoundError(table, id);
    await this.update(table, id, { deleted_at: laterThan(current.updated_at) });
  }

  /** Test/dev helper. */
  reset(): void {
    this.tables.clear();
  }
}
