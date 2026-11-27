import { BASE_COLUMNS } from "./types";

/**
 * Spreadsheet layout. One tab per table; row 1 holds column names.
 * Columns are matched by name, so reordering them by hand in the sheet is safe.
 * New phases add tables/columns here; ensureSchema() adds whatever is missing.
 */
export const SCHEMA_VERSION = 2;

const TABLE_COLUMNS = {
  _meta: ["key", "value"],
  settings: ["key", "value"],
  audit_log: ["action", "entity_type", "entity_id", "ip", "user_agent", "detail"],
  // v2: Vault
  vault_records: [
    "category",
    "title",
    "issuer",
    "issue_date",
    "expiry_date",
    "notes",
    "secure_notes", // encrypted
    "tags", // comma-separated
    "reminder_offsets", // comma-separated days, used by the reminder engine (Phase 3)
    "pinned",
  ],
  secure_fields: ["record_id", "label", "value" /* encrypted */, "mask_hint", "require_pin", "pinned", "sort_order"],
  attachments: [
    "owner_type",
    "owner_id",
    "kind",
    "filename", // encrypted
    "content_type",
    "size_bytes",
    "blob_id", // Drive file id (or memory key in dev)
    "file_key", // encrypted per-file data key
    "sha256", // of the stored ciphertext
  ],
} as const satisfies Record<string, readonly string[]>;

export type TableName = keyof typeof TABLE_COLUMNS;

export const TABLES = Object.keys(TABLE_COLUMNS) as TableName[];

export function columnsFor(table: string): string[] {
  const own = (TABLE_COLUMNS as Record<string, readonly string[]>)[table];
  if (!own) throw new Error(`Unknown table '${table}'`);
  return [...BASE_COLUMNS, ...own];
}

export function isKnownTable(table: string): table is TableName {
  return Object.prototype.hasOwnProperty.call(TABLE_COLUMNS, table);
}
