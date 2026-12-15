import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { todayIso } from "@/lib/format";
import { parseKeyring } from "@/server/crypto/aead";
import { MemoryBlobStore } from "@/server/files/blob-store";
import { DryRunSender, type PushPayload } from "@/server/notifications/push";
import { createNotificationsService } from "@/server/notifications/service";
import { calendarFeed } from "@/server/notifications/feed";
import { createPaymentsService } from "@/server/payments/service";
import { addDays } from "@/server/reminders/dates";
import { materialise } from "@/server/reminders/materialise";
import { DAILY_OPEN_DAYS, taskSpecs, WEEKLY_HORIZON_DAYS } from "@/server/reminders/specs";
import { search } from "@/server/search/service";
import { MemoryStore } from "@/server/store/memory-store";
import type { StoredRow } from "@/server/store/types";
import { NeedsConfirmationError } from "@/server/vault/errors";
import { taskInput, type TaskInput } from "@/server/tasks/model";
import { createTasksService } from "@/server/tasks/service";
import { createVaultService } from "@/server/vault/service";

const TODAY = todayIso(); // repeats start no earlier than the day a to-do is added (real "now")
const task = (over: Partial<TaskInput> = {}): TaskInput => taskInput.parse({ title: "Pay school fees", startDate: addDays(TODAY, 3), ...over });

let store: MemoryStore;
const svc = (today = TODAY) => createTasksService({ store, today });
const items = async (id: string) => (await store.list("due_items")).filter((d) => d.source_id === id).sort((a, b) => a.due_date.localeCompare(b.due_date));
const open = async (id: string) => (await items(id)).filter((d) => d.status === "OPEN");

beforeEach(async () => {
  store = new MemoryStore();
  await store.ensureSchema();
});

describe("taskSpecs (pure)", () => {
  const row = (over: Partial<StoredRow>): StoredRow =>
    ({ id: "t1", created_at: "2026-01-10T03:00:00.000Z", updated_at: "", deleted_at: "", title: "Gym", start_date: "2026-01-31", repeat: "MONTHLY", ...over }) as StoredRow;

  it("monthly repeats are month-end safe, from the anchor", () => {
    const s = taskSpecs(row({}), "2026-01-10");
    expect(s.slice(0, 4).map((x) => x.dueDate)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(s[1]).toMatchObject({ sourceType: "TASK", kind: "TASK", cycleKey: "2026-02", title: "Gym" });
  });

  it("weekly repeats look only 12 weeks ahead", () => {
    const s = taskSpecs(row({ repeat: "WEEKLY", start_date: "2026-01-10" }), "2026-01-10");
    expect(s[0]).toMatchObject({ dueDate: "2026-01-10", cycleKey: "wk-0" });
    expect(s.at(-1)!.dueDate <= addDays("2026-01-10", WEEKLY_HORIZON_DAYS)).toBe(true);
    expect(s).toHaveLength(13);
  });

  it("daily repeats keep only the next two days open, from today or a later start", () => {
    const s = taskSpecs(row({ repeat: "DAILY", start_date: "2026-01-01" }), "2026-01-20");
    expect(s.map((x) => [x.dueDate, x.cycleKey])).toEqual([
      ["2026-01-20", "day-2026-01-20"],
      ["2026-01-21", "day-2026-01-21"],
    ]);
    expect(s).toHaveLength(DAILY_OPEN_DAYS);
    expect(taskSpecs(row({ repeat: "DAILY", start_date: "2026-03-01" }), "2026-01-20").map((x) => x.dueDate)).toEqual(["2026-03-01", "2026-03-02"]);
  });

  it("yearly repeats keep 29 Feb as 28 Feb in other years", () => {
    const s = taskSpecs(row({ repeat: "YEARLY", start_date: "2028-02-29", created_at: "2028-01-01T00:00:00Z" }), "2028-01-01");
    expect(s.map((x) => x.dueDate)).toEqual(["2028-02-29"]);
    expect(taskSpecs(row({ repeat: "YEARLY", start_date: "2028-02-29", created_at: "2028-01-01T00:00:00Z" }), "2029-01-01").map((x) => x.dueDate)).toEqual([
      "2028-02-29",
      "2029-02-28",
    ]);
  });

  it("repeats before the day it was added are skipped; a one-off always counts", () => {
    const old = row({ repeat: "WEEKLY", start_date: "2025-06-01", created_at: "2026-01-10T03:00:00.000Z" });
    expect(taskSpecs(old, "2026-01-10")[0].dueDate >= "2026-01-10").toBe(true);
    expect(taskSpecs(row({ repeat: "NONE", start_date: "2025-06-01" }), "2026-01-10")).toMatchObject([{ dueDate: "2025-06-01", cycleKey: "on-2025-06-01" }]);
  });

  it("deleted or dateless to-dos produce nothing; unknown repeat means one-off", () => {
    expect(taskSpecs(row({ deleted_at: "x" }), "2026-01-10")).toEqual([]);
    expect(taskSpecs(row({ start_date: "" }), "2026-01-10")).toEqual([]);
    expect(taskSpecs(row({ repeat: "HOURLY" }), "2026-01-10")).toHaveLength(1);
  });
});

describe("to-dos service", () => {
  it("keeps an optional time; daily to-dos only remind on the day", async () => {
    const t = await svc().createTask(task({ repeat: "DAILY", time: "19:30", reminderOffsets: [7, 1, 0] }));
    expect(t).toMatchObject({ time: "19:30", reminderOffsets: [0] });
    expect(taskInput.safeParse({ title: "x", startDate: TODAY, time: "25:00" }).success).toBe(false);
    expect((await svc().createTask(task())).time).toBe("");
  });

  it("a missed day of a daily to-do is cancelled on the next refresh, not left overdue", async () => {
    const t = await svc().createTask(task({ repeat: "DAILY", startDate: TODAY }));
    expect((await open(t.id)).map((d) => d.due_date)).toEqual([TODAY, addDays(TODAY, 1)]);
    await createPaymentsService({ store, today: addDays(TODAY, 2) }).ensureFresh(async () => null, async () => {});
    const after = await items(t.id);
    expect(after.filter((d) => d.status === "OPEN").map((d) => d.due_date)).toEqual([addDays(TODAY, 2), addDays(TODAY, 3)]);
    expect(after.filter((d) => d.status === "CANCELLED").map((d) => d.due_date)).toEqual([TODAY, addDays(TODAY, 1)]);
  });

  it("doing today and tomorrow of a daily to-do keeps a next day open; undo puts it back", async () => {
    const t = await svc().createTask(task({ repeat: "DAILY", startDate: TODAY }));
    const pay = createPaymentsService({ store, today: TODAY });
    const [today, tomorrow] = await open(t.id);
    await pay.resolve(today.id, "DONE");
    await pay.resolve(tomorrow.id, "SKIPPED");
    expect((await open(t.id)).map((d) => d.due_date)).toEqual([addDays(TODAY, 2), addDays(TODAY, 3)]);
    expect((await svc().getTask(t.id)).next?.dueDate).toBe(addDays(TODAY, 2)); // not shown as finished

    await pay.reopen(tomorrow.id);
    expect((await open(t.id)).map((d) => d.due_date)).toEqual([addDays(TODAY, 1), addDays(TODAY, 2)]);
    await pay.reopen(today.id);
    expect((await open(t.id)).map((d) => d.due_date)).toEqual([TODAY, addDays(TODAY, 1)]);
  });

  it("a one-off to-do becomes one item on the timeline; Home and the due view see it", async () => {
    const t = await svc().createTask(task());
    expect(await items(t.id)).toMatchObject([{ source_type: "TASK", kind: "TASK", cycle_key: `on-${addDays(TODAY, 3)}`, title: "Pay school fees", status: "OPEN" }]);
    expect(t.next?.dueDate).toBe(addDays(TODAY, 3));
    const pay = createPaymentsService({ store, today: TODAY });
    const [a] = await pay.attention();
    expect(a).toMatchObject({ sourceKind: "TASK", daysLeft: 3 });
    expect((await pay.getDue(a.id)).task).toMatchObject({ id: t.id, title: "Pay school fees" });
    await pay.resolve(a.id, "DONE");
    expect((await svc().getTask(t.id)).next).toBeNull();
  });

  it("a monthly to-do keeps going after Done; renaming keeps the same rows", async () => {
    const t = await svc().createTask(task({ repeat: "MONTHLY", startDate: TODAY }));
    const before = await open(t.id);
    expect(before.length).toBeGreaterThanOrEqual(13);
    await createPaymentsService({ store, today: TODAY }).resolve(before[0].id, "DONE");
    expect((await svc().getTask(t.id)).next?.id).toBe(before[1].id);

    await svc().updateTask(t.id, task({ title: "School fees", repeat: "MONTHLY", startDate: TODAY }));
    expect(await store.get("due_items", before[1].id)).toMatchObject({ status: "OPEN", title: "School fees" });
    expect(await store.get("due_items", before[0].id)).toMatchObject({ status: "DONE", title: "Pay school fees" }); // history untouched
  });

  it("moving a one-off replaces the open item; turning a repeat off cancels the rest", async () => {
    const t = await svc().createTask(task());
    const [first] = await open(t.id);
    await svc().updateTask(t.id, task({ startDate: addDays(TODAY, 5) }));
    expect((await store.get("due_items", first.id))!.status).toBe("CANCELLED");
    expect((await open(t.id)).map((d) => d.due_date)).toEqual([addDays(TODAY, 5)]);

    const w = await svc().createTask(task({ title: "Bins", repeat: "WEEKLY", startDate: TODAY }));
    expect((await open(w.id)).length).toBe(13);
    await svc().updateTask(w.id, task({ title: "Bins", repeat: "NONE", startDate: TODAY }));
    expect((await open(w.id)).map((d) => d.cycle_key)).toEqual([`on-${TODAY}`]);
  });

  it("deleting cancels open items and keeps done ones", async () => {
    const t = await svc().createTask(task({ repeat: "WEEKLY", startDate: TODAY }));
    const [first] = await open(t.id);
    await createPaymentsService({ store, today: TODAY }).resolve(first.id, "DONE");
    await svc().deleteTask(t.id);
    expect(await open(t.id)).toEqual([]);
    expect((await store.get("due_items", first.id))!.status).toBe("DONE");
    expect(await svc().listTasks()).toEqual([]);
  });

  it("validates and guards card numbers", async () => {
    expect(() => task({ title: "" })).toThrow(/Enter what to do/);
    expect(() => task({ startDate: "2026-02-30" })).toThrow(/real date/);
    await expect(svc().createTask(task({ notes: "card 4111 1111 1111 1111" }))).rejects.toBeInstanceOf(NeedsConfirmationError);
  });

  it("uses its reminder days in the morning digest and the calendar feed, and is searchable", async () => {
    const t = await svc().createTask(task({ title: "Renew gas", startDate: addDays(TODAY, 7), reminderOffsets: [7, 0] }));
    const sent: { endpoint: string; payload: PushPayload }[] = [];
    const n = createNotificationsService({ store, sender: new DryRunSender(sent), today: TODAY, minimal: false });
    expect((await n.digestItems()).map((i) => i.title)).toEqual(["Renew gas"]);
    const ics = await calendarFeed(store, { today: TODAY, origin: "https://x", minimal: false });
    expect(ics).toContain("SUMMARY:Renew gas");
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect((await search(store, "gas")).map((h) => [h.module, h.title])).toEqual([["todos", "Renew gas"]]);
    void t;
  });
});

describe("optional file encryption", () => {
  const ring = parseKeyring(`k1:${randomBytes(32).toString("base64")}`, "k1");
  const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

  class NamedBlobs extends MemoryBlobStore {
    names: (string | undefined)[] = [];
    async put(bytes: Buffer, as?: { name: string; mimeType: string }) {
      this.names.push(as ? `${as.name}|${as.mimeType}` : undefined);
      return super.put(bytes);
    }
  }

  async function setup() {
    const blobs = new NamedBlobs();
    const v = createVaultService({ store, blobs, ring });
    const r = await v.createRecord({ category: "OTHER", title: "Doc", issuer: "", issueDate: "", expiryDate: "", notes: "", tags: [], pinned: false, acknowledgeWarnings: false });
    return { blobs, v, r };
  }

  it("readable files are stored as-is, under their real name, with a plain filename in the sheet", async () => {
    const { blobs, v, r } = await setup();
    const a = await v.addAttachment({ ownerType: "vault_record", ownerId: r.id, kind: "DOCUMENT", filename: "Policy 2026.pdf", bytes: PDF, encrypt: false });
    expect(a).toMatchObject({ encrypted: false, filename: "Policy 2026.pdf" });
    const row = (await store.get("attachments", a.id))!;
    expect(row).toMatchObject({ encrypted: "false", filename: "Policy 2026.pdf", file_key: "" });
    expect(blobs.names).toEqual(["Policy 2026.pdf|application/pdf"]);
    expect(await blobs.get(row.blob_id)).toEqual(PDF);
    expect((await v.getAttachment(a.id)).bytes).toEqual(PDF);
  });

  it("encrypted stays the default: random blob, encrypted name and key", async () => {
    const { blobs, v, r } = await setup();
    const a = await v.addAttachment({ ownerType: "vault_record", ownerId: r.id, kind: "DOCUMENT", filename: "x.pdf", bytes: PDF });
    const row = (await store.get("attachments", a.id))!;
    expect(a.encrypted).toBe(true);
    expect(row.filename).toMatch(/^enc:v1:/);
    expect(row.file_key).toMatch(/^enc:v1:/);
    expect(blobs.names).toEqual([undefined]);
    expect((await blobs.get(row.blob_id)).includes(Buffer.from("%PDF"))).toBe(false);
    expect((await v.getAttachment(a.id)).bytes).toEqual(PDF);
  });

  it("rows from before this option (no 'encrypted' value) still read as encrypted", async () => {
    const { v, r } = await setup();
    const a = await v.addAttachment({ ownerType: "vault_record", ownerId: r.id, kind: "DOCUMENT", filename: "x.pdf", bytes: PDF });
    await store.update("attachments", a.id, { encrypted: "" });
    expect((await v.getAttachment(a.id)).bytes).toEqual(PDF);
    expect((await v.listAttachments("vault_record", [r.id]))[0].encrypted).toBe(true);
  });

  it("a readable file that was swapped in Drive for something else is refused", async () => {
    const { blobs, v, r } = await setup();
    const a = await v.addAttachment({ ownerType: "vault_record", ownerId: r.id, kind: "DOCUMENT", filename: "x.pdf", bytes: PDF, encrypt: false });
    const row = (await store.get("attachments", a.id))!;
    const evil = Buffer.from("<html><script>alert(1)</script>");
    const id = await blobs.put(evil);
    await store.update("attachments", a.id, { blob_id: id, sha256: (await import("node:crypto")).createHash("sha256").update(evil).digest("hex") });
    await expect(v.getAttachment(a.id)).rejects.toThrow(/integrity/);
    void row;
  });
});

describe("finished one-off to-dos leave after 3 days", () => {
  const pay = () => createPaymentsService({ store, today: TODAY });
  /** Marks the to-do's only occurrence done, as if `daysAgo` days ago. */
  async function finish(id: string, daysAgo: number, status: "DONE" | "SKIPPED" = "DONE") {
    const [occ] = await open(id);
    await pay().resolve(occ.id, status);
    await store.update("due_items", occ.id, { resolved_at: `${addDays(TODAY, -daysAgo)}T10:00:00.000Z` });
    return occ.id;
  }
  const listed = async () => (await svc().listTasks()).map((t) => t.title);

  it("stays in the list (with Undo) for 2 days, then leaves it and is deleted by the daily cleanup", async () => {
    const t = await svc().createTask(task({ title: "Call Ceylinco", startDate: TODAY }));
    const occ = await finish(t.id, 2);
    expect(await listed()).toEqual(["Call Ceylinco"]);
    expect(await svc().purgeFinished()).toBe(0);

    await store.update("due_items", occ, { resolved_at: `${addDays(TODAY, -3)}T10:00:00.000Z` });
    expect(await listed()).toEqual([]);
    expect(await svc().purgeFinished()).toBe(1);
    expect(await store.get("tasks", t.id)).toMatchObject({ deleted_at: expect.stringMatching(/.+/) });
    expect(await store.list("due_items")).toEqual([]); // gone from the calendar and history too
    expect(await svc().purgeFinished()).toBe(0);
  });

  it("a skipped one-off leaves the same way", async () => {
    const t = await svc().createTask(task({ title: "Renew gym card", startDate: TODAY }));
    await finish(t.id, 3, "SKIPPED");
    expect(await listed()).toEqual([]);
    expect(await svc().purgeFinished()).toBe(1);
  });

  it("counts the Sri Lanka day it was done, not the UTC day", async () => {
    const t = await svc().createTask(task({ title: "Late-night task", startDate: TODAY }));
    const occ = await finish(t.id, 3);
    // 20:00 UTC three days ago is 01:30 the next morning in Colombo: only 2 days ago there.
    await store.update("due_items", occ, { resolved_at: `${addDays(TODAY, -3)}T20:00:00.000Z` });
    expect(await listed()).toEqual(["Late-night task"]);
    expect(await svc().purgeFinished()).toBe(0);
  });

  it("deletes at most the limit per run; the next run finishes the rest", async () => {
    for (const title of ["A", "B", "C"]) await finish((await svc().createTask(task({ title, startDate: TODAY }))).id, 5);
    expect(await svc().purgeFinished(2)).toBe(2);
    expect(await svc().purgeFinished(2)).toBe(1);
    expect(await store.list("tasks")).toEqual([]);
  });

  it.each(["tasks", "due_items"])("a cleanup cut short (failing on %s) never brings the finished to-do back as open", async (failOn) => {
    const t = await svc().createTask(task({ title: "Paid the dentist", startDate: TODAY }));
    await finish(t.id, 4);
    const real = store.softDelete.bind(store);
    const spy = vi.spyOn(store, "softDelete").mockImplementation(async (table, id) => {
      if (table === failOn) throw new Error("Sheets 503");
      return real(table, id);
    });
    await expect(svc().purgeFinished()).rejects.toThrow("Sheets 503");
    spy.mockRestore();
    await materialise(store, TODAY); // what the next daily run does first
    expect(await open(t.id)).toEqual([]);
    expect(await listed()).toEqual([]);
  });

  it("leaves open one-offs and repeating to-dos alone", async () => {
    await svc().createTask(task({ title: "Still to do", startDate: TODAY }));
    const weekly = await svc().createTask(task({ title: "Weekly review", startDate: TODAY, repeat: "WEEKLY" }));
    const [first] = await open(weekly.id);
    await pay().resolve(first.id, "DONE");
    await store.update("due_items", first.id, { resolved_at: `${addDays(TODAY, -10)}T10:00:00.000Z` });
    expect((await listed()).sort()).toEqual(["Still to do", "Weekly review"]);
    expect(await svc().purgeFinished()).toBe(0);
  });
});
