import { columnsFor, isKnownTable, SCHEMA_VERSION, TABLES } from "./schema";
import { applyPatch, buildNewRow, laterThan, nowIso } from "./rows";
import { isRateLimited, isRetryable } from "@/server/google/retry";
import { columnLetter, tabRange, type SheetsApi } from "./sheets-api";

const APPEND_ATTEMPTS = 4;
import {
  ConflictError,
  NotFoundError,
  UnknownTableError,
  type ListOptions,
  type RawRow,
  type Store,
  type StoredRow,
} from "./types";

interface LoadedTable {
  at: number;
  headers: string[];
  rows: { rowNumber: number; row: StoredRow }[];
}

export interface DataIssue {
  table: string;
  rowNumber: number;
  problem: string;
}

const DATA_RANGE = "A1:ZZ";

/**
 * Store backed by one Google spreadsheet: one tab per table, row 1 = column names.
 * Rows are never physically deleted by normal use (soft delete), so row numbers stay stable.
 */
export class SheetsStore implements Store {
  readonly kind = "sheets" as const;
  private cache = new Map<string, LoadedTable>();
  private schemaEnsured = false;
  private issues: DataIssue[] = [];

  constructor(
    private api: SheetsApi,
    private cacheTtlMs = 30_000,
  ) {}

  async ensureSchema(): Promise<void> {
    if (this.schemaEnsured) return;
    const existing = new Set(await this.api.listTabs());
    const missing = TABLES.filter((t) => !existing.has(t));
    if (missing.length) await this.api.addTabs(missing);

    const headerRows = await this.api.batchGetValues(TABLES.map((t) => tabRange(t, "1:1")));
    for (let i = 0; i < TABLES.length; i++) {
      const table = TABLES[i];
      const current = (headerRows[i]?.[0] ?? []).map((h) => String(h).trim());
      const wanted = columnsFor(table);
      if (current.filter(Boolean).length === 0) {
        await this.api.updateValues(tabRange(table, `A1:${columnLetter(wanted.length)}1`), [wanted]);
        continue;
      }
      const toAdd = wanted.filter((c) => !current.includes(c));
      if (toAdd.length) {
        const start = current.length + 1;
        await this.api.updateValues(
          tabRange(table, `${columnLetter(start)}1:${columnLetter(start + toAdd.length - 1)}1`),
          [toAdd],
        );
      }
    }
    this.cache.clear();
    this.schemaEnsured = true;

    const meta = await this.list("_meta");
    const version = meta.find((r) => r.key === "schema_version");
    if (!version) await this.insert("_meta", [{ key: "schema_version", value: String(SCHEMA_VERSION) }]);
    else if (Number(version.value) < SCHEMA_VERSION) {
      await this.update("_meta", version.id, { value: String(SCHEMA_VERSION) });
    }
  }

  /** Rows the app skipped because they were malformed (e.g. hand edits without an id). */
  dataIssues(): DataIssue[] {
    return [...this.issues];
  }

  private assertTable(table: string) {
    if (!isKnownTable(table)) throw new UnknownTableError(table);
  }

  private parse(table: string, values: string[][]): LoadedTable {
    const headers = (values[0] ?? []).map((h) => String(h).trim());
    const rows: LoadedTable["rows"] = [];
    this.issues = this.issues.filter((i) => i.table !== table);
    const seen = new Set<string>();
    for (let i = 1; i < values.length; i++) {
      const cells = values[i] ?? [];
      if (cells.every((c) => String(c ?? "").trim() === "")) continue;
      const row: RawRow = {};
      headers.forEach((h, idx) => {
        if (h) row[h] = String(cells[idx] ?? "");
      });
      for (const col of columnsFor(table)) row[col] ??= "";
      const rowNumber = i + 1;
      if (!row.id) {
        this.issues.push({ table, rowNumber, problem: "missing id" });
        continue;
      }
      if (seen.has(row.id)) {
        this.issues.push({ table, rowNumber, problem: "duplicate id" });
        continue;
      }
      seen.add(row.id);
      rows.push({ rowNumber, row: row as StoredRow });
    }
    return { at: Date.now(), headers, rows };
  }

  private async load(table: string, fresh = false): Promise<LoadedTable> {
    this.assertTable(table);
    const hit = this.cache.get(table);
    if (!fresh && hit && Date.now() - hit.at < this.cacheTtlMs) return hit;
    const loaded = this.parse(table, await this.api.getValues(tabRange(table, DATA_RANGE)));
    this.cache.set(table, loaded);
    return loaded;
  }

  private visible(t: LoadedTable, opts: ListOptions): StoredRow[] {
    return t.rows.filter((r) => opts.includeDeleted || !r.row.deleted_at).map((r) => ({ ...r.row }));
  }

  async list(table: string, opts: ListOptions = {}): Promise<StoredRow[]> {
    return this.visible(await this.load(table, opts.fresh), opts);
  }

  async batchList(tables: string[], opts: ListOptions = {}): Promise<Record<string, StoredRow[]>> {
    tables.forEach((t) => this.assertTable(t));
    const stale = tables.filter((t) => {
      const hit = this.cache.get(t);
      return !hit || Date.now() - hit.at >= this.cacheTtlMs;
    });
    if (stale.length) {
      const results = await this.api.batchGetValues(stale.map((t) => tabRange(t, DATA_RANGE)));
      stale.forEach((t, i) => this.cache.set(t, this.parse(t, results[i] ?? [])));
    }
    const out: Record<string, StoredRow[]> = {};
    for (const t of tables) out[t] = this.visible(this.cache.get(t)!, opts);
    return out;
  }

  /** Whether every one of these new rows is already in the sheet (fresh read). */
  private async rowsPresent(table: string, rows: StoredRow[]): Promise<boolean> {
    const ids = new Set((await this.load(table, true)).rows.map((r) => r.row.id));
    return rows.every((r) => ids.has(r.id));
  }

  async get(table: string, id: string): Promise<StoredRow | null> {
    const t = await this.load(table);
    const hit = t.rows.find((r) => r.row.id === id);
    return hit ? { ...hit.row } : null;
  }

  private toCells(headers: string[], row: StoredRow): string[] {
    return headers.map((h) => (h ? (row[h] ?? "") : ""));
  }

  async insert(table: string, input: RawRow[]): Promise<StoredRow[]> {
    if (input.length === 0) return [];
    const t = await this.load(table);
    const now = nowIso();
    const created = input.map((r) => buildNewRow(table, r, now));
    const values = created.map((r) => this.toCells(t.headers, r));
    // One append is all-or-nothing, but Google can apply it and still answer with an error (a
    // timeout, a 503). So after any error, look for the new ids before trying again or failing:
    // retrying blindly would add the same rows twice.
    for (let attempt = 1; ; attempt++) {
      try {
        await this.api.appendValues(tabRange(table, "A1"), values);
        break;
      } catch (err) {
        // A 429 was rejected, so nothing was written: retry without spending quota on a check.
        // Otherwise the outcome is unknown: look first, and if even that fails, stop rather than
        // risk adding the rows twice.
        if (!isRateLimited(err)) {
          let present: boolean;
          try {
            present = await this.rowsPresent(table, created);
          } catch {
            throw err;
          }
          if (present) break;
        }
        if (!isRetryable(err) || attempt >= APPEND_ATTEMPTS) throw err;
        await new Promise((r) => setTimeout(r, 400 * 2 ** (attempt - 1) + Math.floor(Math.random() * 100)));
      }
    }
    this.cache.delete(table);
    return created;
  }

  async update(table: string, id: string, patch: RawRow, expectedUpdatedAt?: string): Promise<StoredRow> {
    // Always re-read before writing so a hand edit or row move in the sheet isn't clobbered.
    const t = await this.load(table, true);
    const hit = t.rows.find((r) => r.row.id === id);
    if (!hit) throw new NotFoundError(table, id);
    if (expectedUpdatedAt !== undefined && hit.row.updated_at !== expectedUpdatedAt) {
      throw new ConflictError(table);
    }
    const next = applyPatch(table, hit.row, patch, laterThan(hit.row.updated_at));
    const last = columnLetter(Math.max(t.headers.length, 1));
    await this.api.updateValues(tabRange(table, `A${hit.rowNumber}:${last}${hit.rowNumber}`), [
      this.toCells(t.headers, next),
    ]);
    this.cache.delete(table);
    return { ...next };
  }

  async softDelete(table: string, id: string): Promise<void> {
    const current = await this.get(table, id);
    if (!current) throw new NotFoundError(table, id);
    await this.update(table, id, { deleted_at: laterThan(current.updated_at) });
  }
}
