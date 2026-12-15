/**
 * The small slice of the Google Sheets API the store needs. Keeping it this narrow lets the
 * SheetsStore logic be tested against an in-memory fake (tests/fakes/fake-sheets-api.ts).
 */
export interface SheetsApi {
  listTabs(): Promise<string[]>;
  addTabs(titles: string[]): Promise<void>;
  /** Returns rows of cell strings for an A1 range; trailing empty cells/rows may be omitted. */
  getValues(range: string): Promise<string[][]>;
  batchGetValues(ranges: string[]): Promise<string[][][]>;
  /** Writes values as RAW (never parsed as formulas). */
  updateValues(range: string, values: string[][]): Promise<void>;
  /**
   * Appends rows after the last row of the table in `range`, as RAW, inserting new rows.
   * Must not retry on its own (the caller checks for a lost response first).
   */
  appendValues(range: string, values: string[][]): Promise<void>;
}

/** 1 -> A, 26 -> Z, 27 -> AA */
export function columnLetter(index1: number): string {
  let n = index1;
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function tabRange(tab: string, a1?: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(tab)) throw new Error("Invalid tab name");
  return a1 ? `'${tab}'!${a1}` : `'${tab}'`;
}
