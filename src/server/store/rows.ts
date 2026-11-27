import { randomUUID } from "node:crypto";
import { columnsFor } from "./schema";
import type { RawRow, StoredRow } from "./types";

export function newId(): string {
  return randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** Builds a complete row for insert: base columns filled, unknown keys dropped, missing keys blank. */
export function buildNewRow(table: string, input: RawRow, now = nowIso()): StoredRow {
  const row: RawRow = {};
  for (const col of columnsFor(table)) row[col] = input[col] ?? "";
  row.id = input.id || newId();
  row.created_at = input.created_at || now;
  row.updated_at = now;
  row.deleted_at = input.deleted_at ?? "";
  return row as StoredRow;
}

/** Applies a patch: base columns are protected except deleted_at; updated_at always bumps. */
export function applyPatch(table: string, current: StoredRow, patch: RawRow, now = nowIso()): StoredRow {
  const allowed = new Set(columnsFor(table));
  const next: RawRow = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (!allowed.has(k) || k === "id" || k === "created_at" || k === "updated_at") continue;
    next[k] = v ?? "";
  }
  next.updated_at = now;
  return next as StoredRow;
}

/** Guarantees updated_at moves forward even when two writes land in the same millisecond. */
export function laterThan(previous: string, candidate = nowIso()): string {
  if (candidate > previous) return candidate;
  const bumped = new Date(Date.parse(previous) + 1);
  return Number.isNaN(bumped.getTime()) ? candidate : bumped.toISOString();
}
