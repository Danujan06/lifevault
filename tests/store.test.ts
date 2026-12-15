import { beforeEach, describe, expect, it } from "vitest";
import { MemoryStore } from "@/server/store/memory-store";
import { columnsFor, SCHEMA_VERSION } from "@/server/store/schema";
import { columnLetter } from "@/server/store/sheets-api";
import { SheetsStore } from "@/server/store/sheets-store";
import { ConflictError, NotFoundError, UnknownTableError, type Store } from "@/server/store/types";
import { FakeSheetsApi } from "./fakes/fake-sheets-api";

/** The same behaviour is required from every Store implementation. */
const implementations: [string, () => Store][] = [
  ["MemoryStore", () => new MemoryStore()],
  ["SheetsStore", () => new SheetsStore(new FakeSheetsApi(), 0)],
];

describe.each(implementations)("%s contract", (_name, make) => {
  let store: Store;
  beforeEach(async () => {
    store = make();
    await store.ensureSchema();
  });

  it("inserts rows with generated ids and timestamps", async () => {
    const [row] = await store.insert("settings", [{ key: "theme", value: "dark" }]);
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.created_at).toBe(row.updated_at);
    expect(row.deleted_at).toBe("");
    expect(await store.get("settings", row.id)).toMatchObject({ key: "theme", value: "dark" });
  });

  it("drops unknown columns on insert", async () => {
    const [row] = await store.insert("settings", [{ key: "a", value: "1", sneaky: "x" }]);
    expect(row).not.toHaveProperty("sneaky");
  });

  it("lists rows in insertion order", async () => {
    await store.insert("audit_log", [{ action: "one" }, { action: "two" }]);
    await store.insert("audit_log", [{ action: "three" }]);
    expect((await store.list("audit_log")).map((r) => r.action)).toEqual(["one", "two", "three"]);
  });

  it("updates a row, bumps updated_at and protects base columns", async () => {
    const [row] = await store.insert("settings", [{ key: "k", value: "1" }]);
    const updated = await store.update("settings", row.id, { value: "2", id: "hijack", created_at: "1999" });
    expect(updated.value).toBe("2");
    expect(updated.id).toBe(row.id);
    expect(updated.created_at).toBe(row.created_at);
    expect(updated.updated_at > row.updated_at).toBe(true);
    expect((await store.get("settings", row.id))?.value).toBe("2");
  });

  it("detects concurrent edits with expectedUpdatedAt", async () => {
    const [row] = await store.insert("settings", [{ key: "k", value: "1" }]);
    await store.update("settings", row.id, { value: "2" });
    await expect(store.update("settings", row.id, { value: "3" }, row.updated_at)).rejects.toBeInstanceOf(ConflictError);
  });

  it("soft-deletes rows and hides them from list unless asked", async () => {
    const [a, b] = await store.insert("settings", [
      { key: "a", value: "1" },
      { key: "b", value: "2" },
    ]);
    await store.softDelete("settings", a.id);
    expect((await store.list("settings")).map((r) => r.id)).toEqual([b.id]);
    expect((await store.list("settings", { includeDeleted: true })).length).toBe(2);
  });

  it("batchList returns several tables at once", async () => {
    await store.insert("settings", [{ key: "a", value: "1" }]);
    await store.insert("audit_log", [{ action: "x" }]);
    const out = await store.batchList(["settings", "audit_log"]);
    expect(out.settings.length).toBe(1);
    expect(out.audit_log.length).toBe(1);
  });

  it("throws for unknown rows and tables", async () => {
    await expect(store.update("settings", "missing", { value: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(store.list("nope")).rejects.toBeInstanceOf(UnknownTableError);
  });

  it("returns copies so callers can't mutate stored rows", async () => {
    const [row] = await store.insert("settings", [{ key: "a", value: "1" }]);
    const fetched = (await store.get("settings", row.id))!;
    fetched.value = "mutated";
    expect((await store.get("settings", row.id))?.value).toBe("1");
  });
});

describe("SheetsStore specifics", () => {
  let api: FakeSheetsApi;
  let store: SheetsStore;
  beforeEach(async () => {
    api = new FakeSheetsApi();
    store = new SheetsStore(api, 0);
    await store.ensureSchema();
  });

  const googleError = (code: number) => Object.assign(new Error(`HTTP ${code}`), { code });

  it("an append Google applied but answered with an error isn't added twice", async () => {
    const append = api.appendValues.bind(api);
    let calls = 0;
    api.appendValues = async (range, values) => {
      calls++;
      await append(range, values);
      if (calls === 1) throw googleError(503);
    };
    const [row] = await store.insert("settings", [{ key: "k", value: "v" }]);
    expect(calls).toBe(1);
    expect((await store.list("settings")).filter((r) => r.id === row.id)).toHaveLength(1);
  });

  it("an append that really failed is retried once it's clear the rows aren't there", async () => {
    const append = api.appendValues.bind(api);
    let calls = 0;
    api.appendValues = async (range, values) => {
      calls++;
      if (calls === 1) throw googleError(503);
      await append(range, values);
    };
    const [row] = await store.insert("settings", [{ key: "k", value: "v" }]);
    expect(calls).toBe(2);
    expect((await store.list("settings")).filter((r) => r.id === row.id)).toHaveLength(1);
  });

  it("a 429 is retried without reading the table first", async () => {
    const append = api.appendValues.bind(api);
    let calls = 0;
    api.appendValues = async (range, values) => {
      calls++;
      if (calls === 1) throw googleError(429);
      await append(range, values);
    };
    const before = api.calls.length;
    await store.insert("settings", [{ key: "k", value: "v" }]);
    // Only the read insert always does first (this test store has no cache), none after the 429.
    expect(api.calls.slice(before).filter((c) => !c.startsWith("append"))).toHaveLength(1);
    expect(calls).toBe(2);
  });

  it("if the check after an unclear error fails too, it stops instead of appending again", async () => {
    let calls = 0;
    const getValues = api.getValues.bind(api);
    const batchGetValues = api.batchGetValues.bind(api);
    api.appendValues = async () => {
      calls++;
      throw googleError(503);
    };
    // Reads work until the first append, then fail too.
    api.getValues = async (range) => {
      if (calls > 0) throw googleError(503);
      return getValues(range);
    };
    api.batchGetValues = async (ranges) => {
      if (calls > 0) throw googleError(503);
      return batchGetValues(ranges);
    };
    await expect(store.insert("settings", [{ key: "k", value: "v" }])).rejects.toThrow("HTTP 503");
    expect(calls).toBe(1);
  });

  it("a lost response that isn't retryable still succeeds if the rows were saved, and fails if not", async () => {
    const append = api.appendValues.bind(api);
    api.appendValues = async (range, values) => {
      await append(range, values);
      throw new Error("socket hang up");
    };
    await expect(store.insert("settings", [{ key: "a", value: "1" }])).resolves.toHaveLength(1);
    api.appendValues = async () => {
      throw new Error("socket hang up");
    };
    await expect(store.insert("settings", [{ key: "b", value: "2" }])).rejects.toThrow("socket hang up");
  });

  it("creates every tab with its header row and records the schema version", async () => {
    expect(api.rows("settings")[0]).toEqual(columnsFor("settings"));
    expect(api.rows("audit_log")[0]).toEqual(columnsFor("audit_log"));
    const meta = await store.list("_meta");
    expect(meta.find((r) => r.key === "schema_version")?.value).toBe(String(SCHEMA_VERSION));
  });

  it("is idempotent and adds columns that are missing from an existing tab", async () => {
    api.tabs.set("settings", [["id", "key"]]); // an older/hand-edited header
    const again = new SheetsStore(api, 0);
    await again.ensureSchema();
    expect(api.rows("settings")[0]).toEqual(["id", "key", "created_at", "updated_at", "deleted_at", "value"]);
    const metaRows = (await again.list("_meta")).filter((r) => r.key === "schema_version");
    expect(metaRows.length).toBe(1);
  });

  it("maps columns by header name, so reordering columns by hand is safe", async () => {
    const [row] = await store.insert("settings", [{ key: "theme", value: "dark" }]);
    // Simulate the user swapping the "key" and "value" columns in the sheet.
    const grid = api.tabs.get("settings")!;
    const ki = grid[0].indexOf("key");
    const vi = grid[0].indexOf("value");
    for (const r of grid) [r[ki], r[vi]] = [r[vi], r[ki]];
    expect(await store.get("settings", row.id)).toMatchObject({ key: "theme", value: "dark" });
    await store.update("settings", row.id, { value: "light" });
    expect(api.rows("settings")[1][ki]).toBe("light");
  });

  it("writes updates to the right row even after rows above it were added", async () => {
    const [a] = await store.insert("settings", [{ key: "a", value: "1" }]);
    await store.insert("settings", [{ key: "b", value: "2" }]);
    await store.update("settings", a.id, { value: "changed" });
    const rows = api.rows("settings");
    const valueCol = rows[0].indexOf("value");
    expect(rows[1][valueCol]).toBe("changed");
    expect(rows[2][valueCol]).toBe("2");
  });

  it("skips malformed hand-edited rows and reports them as data issues", async () => {
    await store.insert("settings", [{ key: "ok", value: "1" }]);
    const header = api.rows("settings")[0];
    const blankId = header.map((h) => (h === "key" ? "typed by hand" : ""));
    api.tabs.get("settings")!.push(blankId);
    api.tabs.get("settings")!.push([]); // empty row is ignored silently
    const rows = await store.list("settings");
    expect(rows.map((r) => r.key)).toEqual(["ok"]);
    expect(store.dataIssues()).toEqual([{ table: "settings", rowNumber: 3, problem: "missing id" }]);
  });

  it("never sends values that could be interpreted as formulas differently (stored verbatim)", async () => {
    const [row] = await store.insert("settings", [{ key: "f", value: "=IMPORTXML(\"x\")" }]);
    expect((await store.get("settings", row.id))?.value).toBe('=IMPORTXML("x")');
  });

  it("serves repeated reads from cache within the TTL", async () => {
    const cached = new SheetsStore(api, 60_000);
    await cached.list("settings");
    const before = api.calls.length;
    await cached.list("settings");
    await cached.batchList(["settings"]);
    expect(api.calls.length).toBe(before);
  });
});

describe("columnLetter", () => {
  it.each([
    [1, "A"],
    [26, "Z"],
    [27, "AA"],
    [52, "AZ"],
    [702, "ZZ"],
  ])("%i -> %s", (n, s) => expect(columnLetter(n)).toBe(s));
});
