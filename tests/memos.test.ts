import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { parseKeyring } from "@/server/crypto/aead";
import { MemoryBlobStore } from "@/server/files/blob-store";
import { memoInput, type MemoInput } from "@/server/memos/model";
import { createMemosService } from "@/server/memos/service";
import { createPaymentsService } from "@/server/payments/service";
import { MemoryStore } from "@/server/store/memory-store";
import { NeedsConfirmationError } from "@/server/vault/errors";
import { createVaultService } from "@/server/vault/service";

const TODAY = "2026-11-28";
const memo = (over: Partial<MemoInput> = {}): MemoInput => memoInput.parse({ title: "AC service", body: "Call Kumar", remindOn: "2026-12-05", ...over });

let store: MemoryStore;
let blobs: MemoryBlobStore;
const ring = parseKeyring(`k1:${randomBytes(32).toString("base64")}`, "k1");
const svc = () => createMemosService({ store, blobs, ring, today: TODAY });
const items = async (id: string) => (await store.list("due_items")).filter((d) => d.source_id === id);

beforeEach(async () => {
  store = new MemoryStore();
  await store.ensureSchema();
  blobs = new MemoryBlobStore();
});

describe("memos", () => {
  it("a memo with a date puts one MEMO item on the timeline", async () => {
    const m = await svc().createMemo(memo());
    expect(await items(m.id)).toMatchObject([{ source_type: "MEMO", kind: "MEMO", cycle_key: "rem-2026-12-05", due_date: "2026-12-05", title: "AC service", status: "OPEN" }]);
    expect(m.reminder).toMatchObject({ status: "OPEN" });
    const t = await createPaymentsService({ store, today: TODAY }).attention();
    expect(t[0]).toMatchObject({ sourceKind: "MEMO", daysLeft: 7 });
  });

  it("without a date there's nothing on the timeline", async () => {
    const m = await svc().createMemo(memo({ remindOn: "" }));
    expect(await items(m.id)).toEqual([]);
    expect(m.reminder).toBeNull();
  });

  it("editing the text keeps the same item; a new date replaces only the open one", async () => {
    const m = await svc().createMemo(memo());
    const [first] = await items(m.id);
    await svc().updateMemo(m.id, memo({ title: "AC service (bedroom)" }));
    expect(await store.get("due_items", first.id)).toMatchObject({ status: "OPEN", title: "AC service (bedroom)" });
    expect(await items(m.id)).toHaveLength(1);

    await svc().updateMemo(m.id, memo({ remindOn: "2026-12-09" }));
    expect((await store.get("due_items", first.id))!.status).toBe("CANCELLED");
    expect((await items(m.id)).filter((d) => d.status === "OPEN").map((d) => d.due_date)).toEqual(["2026-12-09"]);
  });

  it("done stays done; setting a new date afterwards adds a new reminder", async () => {
    const m = await svc().createMemo(memo());
    const [first] = await items(m.id);
    await createPaymentsService({ store, today: TODAY }).resolve(first.id, "DONE");
    expect((await svc().getMemo(m.id)).reminder).toMatchObject({ status: "DONE" });
    await svc().updateMemo(m.id, memo({ remindOn: "2027-06-05" }));
    expect((await store.get("due_items", first.id))!.status).toBe("DONE");
    expect((await svc().getMemo(m.id)).reminder).toMatchObject({ status: "OPEN" });
  });

  it("deleting cancels the open reminder and removes files", async () => {
    const m = await svc().createMemo(memo());
    const v = createVaultService({ store, blobs, ring });
    const a = await v.addAttachment({ ownerType: "memo", ownerId: m.id, kind: "DOCUMENT", filename: "x.pdf", bytes: Buffer.from("%PDF-1.4\n%%EOF") });
    const res = await svc().deleteMemo(m.id);
    expect(res.attachmentIds).toEqual([a.id]);
    expect((await items(m.id))[0].status).toBe("CANCELLED");
    expect(await svc().listMemos()).toEqual([]);
  });

  it("secure text is encrypted at rest and only returned by reveal", async () => {
    const m = await svc().createMemo(memo({ secureBody: "alarm code 4471" }));
    const raw = (await store.get("memos", m.id))!;
    expect(raw.secure_body).toMatch(/^enc:v1:k1:/);
    expect(JSON.stringify(await svc().getMemo(m.id))).not.toContain("4471");
    expect(m.hasSecureBody).toBe(true);
    expect(await svc().revealSecureBody(m.id)).toBe("alarm code 4471");
    await svc().updateMemo(m.id, memo()); // secureBody undefined: unchanged
    expect(await svc().revealSecureBody(m.id)).toBe("alarm code 4471");
    await svc().updateMemo(m.id, memo({ secureBody: "" }));
    expect((await svc().getMemo(m.id)).hasSecureBody).toBe(false);
  });

  it("asks before saving a card number, in the text or the secure text", async () => {
    await expect(svc().createMemo(memo({ body: "4111 1111 1111 1111" }))).rejects.toBeInstanceOf(NeedsConfirmationError);
    await expect(svc().createMemo(memo({ secureBody: "4111111111111111" }))).rejects.toBeInstanceOf(NeedsConfirmationError);
  });

  it("validates the title and the date; lists pinned first", async () => {
    expect(() => memo({ title: "" })).toThrow(/Enter a title/);
    expect(() => memo({ remindOn: "2026-02-30" })).toThrow(/real date/);
    await svc().createMemo(memo({ title: "B" }));
    await svc().createMemo(memo({ title: "A", pinned: true }));
    expect((await svc().listMemos()).map((m) => m.title)).toEqual(["A", "B"]);
  });
});
