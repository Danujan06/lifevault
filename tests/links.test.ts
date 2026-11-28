import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { linkHost, normaliseLink } from "@/lib/link";
import { parseKeyring } from "@/server/crypto/aead";
import { MemoryBlobStore } from "@/server/files/blob-store";
import { invoiceInput } from "@/server/purchases/model";
import { createPurchasesService } from "@/server/purchases/service";
import { todayIso } from "@/lib/format";
import { MemoryStore } from "@/server/store/memory-store";
import { NeedsConfirmationError, ValidationError } from "@/server/vault/errors";
import { createVaultService } from "@/server/vault/service";

describe("normaliseLink", () => {
  it("accepts http(s) links and adds https:// to bare addresses", () => {
    expect(normaliseLink("https://example.com/a?b=1#c")).toBe("https://example.com/a?b=1#c");
    expect(normaliseLink("  http://example.com ")).toBe("http://example.com/");
    expect(normaliseLink("www.ird.gov.lk/en")).toBe("https://www.ird.gov.lk/en");
    expect(normaliseLink("docs.google.com/document/d/abc")).toBe("https://docs.google.com/document/d/abc");
    expect(normaliseLink("HTTPS://Example.COM")).toBe("https://example.com/");
  });

  it("refuses anything that could run script, open files or hide a phishing host", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox",
      "file:///C:/Windows/win.ini",
      "ftp://example.com/x",
      "https://user:pass@example.com",
      "https://bank.com@evil.com",
      "not a link",
      "localhost",
      "",
      `https://example.com/${"a".repeat(2001)}`,
    ]) {
      expect(normaliseLink(bad), bad).toBeNull();
    }
  });

  it("shows the host without www", () => {
    expect(linkHost("https://www.example.com/x")).toBe("example.com");
    expect(linkHost("nope")).toBe("");
  });
});

describe("links as attachments", () => {
  let store: MemoryStore;
  let blobs: MemoryBlobStore;
  const ring = parseKeyring(`k1:${randomBytes(32).toString("base64")}`, "k1");
  const vault = () => createVaultService({ store, blobs, ring });

  beforeEach(async () => {
    store = new MemoryStore();
    await store.ensureSchema();
    blobs = new MemoryBlobStore();
  });

  const record = () => vault().createRecord({ category: "INSURANCE", title: "Car policy", issuer: "", issueDate: "", expiryDate: "", notes: "", tags: [], pinned: false, acknowledgeWarnings: false });

  it("saves a link next to the files; the name defaults to the host", async () => {
    const r = await record();
    const a = await vault().addLink({ ownerType: "vault_record", ownerId: r.id, url: "www.ceylinco.lk/policy/123", title: "" });
    expect(a).toMatchObject({ kind: "LINK", url: "https://www.ceylinco.lk/policy/123", filename: "ceylinco.lk", encrypted: false });
    const named = await vault().addLink({ ownerType: "vault_record", ownerId: r.id, url: "https://x.example/p", title: "Online portal" });
    expect(named.filename).toBe("Online portal");
    expect((await vault().listAttachments("vault_record", [r.id])).map((x) => x.kind)).toEqual(["LINK", "LINK"]);
    expect((await vault().getRecord(r.id)).record.attachmentCount).toBe(2);
  });

  it("refuses bad addresses, unknown owners, and asks before saving a card number", async () => {
    const r = await record();
    await expect(vault().addLink({ ownerType: "vault_record", ownerId: r.id, url: "javascript:alert(1)", title: "" })).rejects.toBeInstanceOf(ValidationError);
    await expect(vault().addLink({ ownerType: "nope", ownerId: r.id, url: "https://x.com", title: "" })).rejects.toBeInstanceOf(ValidationError);
    await expect(vault().addLink({ ownerType: "vault_record", ownerId: "00000000-0000-4000-8000-000000000000", url: "https://x.com", title: "" })).rejects.toThrow();
    await expect(vault().addLink({ ownerType: "vault_record", ownerId: r.id, url: "https://x.com", title: "card 4111 1111 1111 1111" })).rejects.toBeInstanceOf(NeedsConfirmationError);
  });

  it("a link is never served as a file, and is removed with its owner", async () => {
    const r = await record();
    const a = await vault().addLink({ ownerType: "vault_record", ownerId: r.id, url: "https://x.example", title: "" });
    await expect(vault().getAttachment(a.id)).rejects.toBeInstanceOf(ValidationError);
    await vault().deleteRecord(r.id);
    expect((await store.get("attachments", a.id))!.deleted_at).not.toBe("");
  });

  it("works for every owner type, e.g. a purchase item, and goes when the invoice is deleted", async () => {
    const p = createPurchasesService({ store, blobs, today: todayIso() });
    const inv = await p.createInvoice(invoiceInput.parse({ store: "Abans", purchaseDate: todayIso(), items: [{ itemName: "TV", warrantyMonths: 12 }] }));
    const a = await vault().addLink({ ownerType: "purchase_item", ownerId: inv.items[0].id, url: "https://support.lg.com/warranty", title: "Register warranty" });
    expect((await p.getInvoice(inv.id)).items[0].attachmentCount).toBe(1);
    const res = await p.deleteInvoice(inv.id);
    expect(res.attachmentIds).toContain(a.id);
  });
});
