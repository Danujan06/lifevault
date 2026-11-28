import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { todayIso } from "@/lib/format";
import { parseKeyring } from "@/server/crypto/aead";
import { MemoryBlobStore } from "@/server/files/blob-store";
import { memoInput } from "@/server/memos/model";
import { createMemosService } from "@/server/memos/service";
import { obligationInput } from "@/server/payments/model";
import { createPaymentsService } from "@/server/payments/service";
import { invoiceInput } from "@/server/purchases/model";
import { createPurchasesService } from "@/server/purchases/service";
import { normalise, scoreFields, search } from "@/server/search/service";
import { MemoryStore } from "@/server/store/memory-store";
import { recordInput } from "@/server/vault/model";
import { createVaultService } from "@/server/vault/service";

describe("search scoring", () => {
  it("needs every word, prefers title matches, ignores accents and encrypted cells", () => {
    expect(scoreFields(["dell", "monitor"], ["Dell monitor", ""])).toBeGreaterThan(scoreFields(["dell", "monitor"], ["Screen", "Dell monitor"]));
    expect(scoreFields(["dell", "tv"], ["Dell monitor"])).toBe(0);
    expect(normalise("Café ÉLAN")).toBe("cafe elan");
    expect(scoreFields(["secret"], ["Title", "enc:v1:k1:secret"])).toBe(0);
  });
});

describe("global search", () => {
  let store: MemoryStore;
  const ring = parseKeyring(`k1:${randomBytes(32).toString("base64")}`, "k1");

  beforeEach(async () => {
    store = new MemoryStore();
    await store.ensureSchema();
    const blobs = new MemoryBlobStore();
    const today = todayIso();
    await createVaultService({ store, blobs, ring }).createRecord(recordInput.parse({ category: "OTHER", title: "Monitor warranty card", secureNotes: "monitor pin 9999" }));
    await createPaymentsService({ store, today }).createObligation(obligationInput.parse({ type: "SUBSCRIPTION", title: "Netflix", provider: "Netflix Inc", amount: "2990", startDate: today }));
    await createPurchasesService({ store, blobs, today }).createInvoice(
      invoiceInput.parse({ store: "Singer", purchaseDate: today, items: [{ itemName: "27in Monitor", brand: "Dell", model: "S2721", warrantyMonths: 36 }] }),
    );
    await createMemosService({ store, blobs, ring, today }).createMemo(memoInput.parse({ title: "Desk setup", body: "Monitor arm from Daraz", secureBody: "netflix password hint" }));
  });

  it("finds 'monitor' across modules, title matches first", async () => {
    const hits = await search(store, "monitor");
    expect(hits.map((h) => h.module).sort()).toEqual(["memos", "purchases", "vault"]);
    expect(hits.at(-1)!.module).toBe("memos"); // only in the body
    const item = hits.find((h) => h.module === "purchases")!;
    expect(item).toMatchObject({ title: "27in Monitor", subtitle: expect.stringContaining("Dell S2721") });
    expect(item.href).toMatch(/^\/purchases\/[0-9a-f-]{36}#item-/);
  });

  it("matches brand, store and provider; filters by module", async () => {
    expect((await search(store, "dell singer")).map((h) => h.title)).toEqual(["27in Monitor"]);
    expect((await search(store, "netflix inc")).map((h) => h.module)).toEqual(["payments"]);
    expect(await search(store, "monitor", "payments")).toEqual([]);
  });

  it("never searches secure notes or secure memo text", async () => {
    expect(await search(store, "9999")).toEqual([]);
    expect((await search(store, "password hint"))).toEqual([]);
  });
});
