import type { sheets_v4 } from "@googleapis/sheets";
import type { SheetsApi } from "@/server/store/sheets-api";
import { withRetry } from "./retry";

const toStrings = (values: unknown[][] | null | undefined): string[][] =>
  (values ?? []).map((row) => row.map((c) => (c === null || c === undefined ? "" : String(c))));

/** SheetsApi backed by the real Google Sheets v4 API. */
export class GoogleSheetsApi implements SheetsApi {
  constructor(
    private sheets: sheets_v4.Sheets,
    private spreadsheetId: string,
  ) {}

  async listTabs(): Promise<string[]> {
    const res = await withRetry(() =>
      this.sheets.spreadsheets.get({ spreadsheetId: this.spreadsheetId, fields: "sheets.properties.title" }),
    );
    return (res.data.sheets ?? []).map((s) => s.properties?.title ?? "").filter(Boolean);
  }

  async addTabs(titles: string[]): Promise<void> {
    await withRetry(() =>
      this.sheets.spreadsheets.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: { requests: titles.map((title) => ({ addSheet: { properties: { title } } })) },
      }),
    );
  }

  async getValues(range: string): Promise<string[][]> {
    const res = await withRetry(() =>
      this.sheets.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range,
        valueRenderOption: "FORMATTED_VALUE",
      }),
    );
    return toStrings(res.data.values as unknown[][]);
  }

  async batchGetValues(ranges: string[]): Promise<string[][][]> {
    const res = await withRetry(() =>
      this.sheets.spreadsheets.values.batchGet({
        spreadsheetId: this.spreadsheetId,
        ranges,
        valueRenderOption: "FORMATTED_VALUE",
      }),
    );
    const byRange = res.data.valueRanges ?? [];
    return ranges.map((_, i) => toStrings(byRange[i]?.values as unknown[][]));
  }

  async updateValues(range: string, values: string[][]): Promise<void> {
    await withRetry(() =>
      this.sheets.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range,
        valueInputOption: "RAW",
        requestBody: { values },
      }),
    );
  }

  /**
   * Not retried here: an append Google applied but answered with an error would be added twice.
   * SheetsStore.insert retries it only after checking the rows aren't already there.
   */
  async appendValues(range: string, values: string[][]): Promise<void> {
    await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values },
    });
  }
}
