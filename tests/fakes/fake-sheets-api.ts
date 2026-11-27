import type { SheetsApi } from "@/server/store/sheets-api";

/**
 * In-memory spreadsheet that mimics the parts of Google Sheets the store relies on:
 * A1 ranges with quoted tab names, trailing empty cells trimmed, append after the last row.
 */
export class FakeSheetsApi implements SheetsApi {
  tabs = new Map<string, string[][]>();
  calls: string[] = [];

  private parse(range: string): { tab: string; a1: string } {
    const m = /^'([^']+)'(?:!(.+))?$/.exec(range);
    if (!m) throw new Error(`bad range ${range}`);
    return { tab: m[1], a1: m[2] ?? "A1:ZZ" };
  }

  private grid(tab: string): string[][] {
    const g = this.tabs.get(tab);
    if (!g) throw Object.assign(new Error(`Unable to parse range: ${tab}`), { code: 400 });
    return g;
  }

  private static col(letters: string): number {
    let n = 0;
    for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n;
  }

  /** Parses "A5:F5", "1:1", "A1:ZZ", "A1" into 1-based bounds (rows may be open-ended). */
  private bounds(a1: string) {
    if (/^\d+:\d+$/.test(a1)) {
      const [r1, r2] = a1.split(":").map(Number);
      return { r1, r2, c1: 1, c2: Infinity };
    }
    const [start, end] = a1.split(":");
    const s = /^([A-Z]+)(\d*)$/.exec(start)!;
    const e = end ? /^([A-Z]+)(\d*)$/.exec(end)! : s;
    return {
      c1: FakeSheetsApi.col(s[1]),
      r1: s[2] ? Number(s[2]) : 1,
      c2: FakeSheetsApi.col(e[1]),
      r2: e[2] ? Number(e[2]) : Infinity,
    };
  }

  private trim(rows: string[][]): string[][] {
    const out = rows.map((r) => {
      const copy = [...r];
      while (copy.length && (copy[copy.length - 1] ?? "") === "") copy.pop();
      return copy;
    });
    while (out.length && out[out.length - 1].length === 0) out.pop();
    return out;
  }

  async listTabs() {
    this.calls.push("listTabs");
    return [...this.tabs.keys()];
  }

  async addTabs(titles: string[]) {
    this.calls.push(`addTabs:${titles.join(",")}`);
    for (const t of titles) {
      if (this.tabs.has(t)) throw new Error(`tab exists ${t}`);
      this.tabs.set(t, []);
    }
  }

  async getValues(range: string) {
    this.calls.push(`get:${range}`);
    const { tab, a1 } = this.parse(range);
    const g = this.grid(tab);
    const b = this.bounds(a1);
    const rows = g.slice(b.r1 - 1, b.r2 === Infinity ? undefined : b.r2).map((r) => r.slice(b.c1 - 1, b.c2 === Infinity ? undefined : b.c2));
    return this.trim(rows);
  }

  async batchGetValues(ranges: string[]) {
    this.calls.push(`batchGet:${ranges.length}`);
    const out: string[][][] = [];
    for (const r of ranges) {
      const { tab, a1 } = this.parse(r);
      const g = this.grid(tab);
      const b = this.bounds(a1);
      out.push(this.trim(g.slice(b.r1 - 1, b.r2 === Infinity ? undefined : b.r2).map((row) => row.slice(b.c1 - 1, b.c2 === Infinity ? undefined : b.c2))));
    }
    return out;
  }

  async updateValues(range: string, values: string[][]) {
    this.calls.push(`update:${range}`);
    const { tab, a1 } = this.parse(range);
    const g = this.grid(tab);
    const b = this.bounds(a1);
    values.forEach((row, i) => {
      const r = b.r1 - 1 + i;
      while (g.length <= r) g.push([]);
      row.forEach((v, j) => {
        const c = b.c1 - 1 + j;
        while (g[r].length <= c) g[r].push("");
        g[r][c] = v;
      });
    });
  }

  async appendValues(range: string, values: string[][]) {
    this.calls.push(`append:${range}`);
    const { tab } = this.parse(range);
    const g = this.grid(tab);
    // Google appends after the last non-empty row of the table.
    let last = g.length;
    while (last > 0 && g[last - 1].every((c) => (c ?? "") === "")) last--;
    g.splice(last, 0, ...values.map((r) => [...r]));
  }

  /** Test helper: what a human would see in the sheet. */
  rows(tab: string): string[][] {
    return this.trim(this.grid(tab));
  }
}
