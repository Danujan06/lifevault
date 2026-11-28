import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { parseKeyring } from "@/server/crypto/aead";
import { MemoryBlobStore } from "@/server/files/blob-store";
import { MemoryStore } from "@/server/store/memory-store";
import { NeedsConfirmationError, ValidationError } from "@/server/vault/errors";
import { fieldUpdate, recordInput, type RecordInput } from "@/server/vault/model";
import { createVaultService, maskHint, safeFilename, type VaultService } from "@/server/vault/service";
import { jpegWithExif } from "./files.test";

const record = (over: Partial<RecordInput> = {}): RecordInput =>
  recordInput.parse({ category: "TAX", title: "Income tax", issuer: "IRD", ...over });

describe("vault service", () => {
  let store: MemoryStore;
  let blobs: MemoryBlobStore;
  let v: VaultService;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.ensureSchema();
    blobs = new MemoryBlobStore();
    v = createVaultService({ store, blobs, ring: parseKeyring(`k1:${randomBytes(32).toString("base64")}`, "k1") });
  });

  it("creates a record with fields; secret values are encrypted at rest and masked in reads", async () => {
    const r = await v.createRecord(record({ secureNotes: "login hint: blue" }), [
      { label: "TIN", value: "123456789", requirePin: false, pinned: true },
      { label: "PIN code for portal", value: "12", requirePin: true, pinned: false },
    ].map((f, i) => (i === 1 ? { ...f, label: "Portal ref" } : f)));

    const rawFields = await store.list("secure_fields");
    expect(rawFields.every((f) => f.value.startsWith("enc:v1:k1:"))).toBe(true);
    expect(JSON.stringify(rawFields)).not.toContain("123456789");
    expect((await store.get("vault_records", r.id))!.secure_notes).toMatch(/^enc:v1:/);

    const detail = await v.getRecord(r.id);
    expect(detail.record).toMatchObject({ title: "Income tax", hasSecureNotes: true, fieldCount: 2 });
    expect(detail.fields.map((f) => f.masked)).toEqual(["•••• 6789", "••••••"]);
    expect(JSON.stringify(detail)).not.toContain("123456789");

    expect(await v.revealField(detail.fields[0].id)).toBe("123456789");
    expect(await v.revealSecureNotes(r.id)).toBe("login hint: blue");
  });

  it("defaults expiry reminder offsets and normalises tags", async () => {
    const r = await v.createRecord(record({ tags: ["Tax", "tax", "IRD"] }));
    expect(r.reminderOffsets).toEqual([90, 30, 7, 0]);
    expect(r.tags).toEqual(["tax", "ird"]);
  });

  it("rejects an expiry before the issue date and impossible dates", () => {
    expect(() => record({ issueDate: "2026-05-01", expiryDate: "2026-04-01" })).toThrow(/before the issue date/);
    expect(() => record({ expiryDate: "2026-02-30" })).toThrow(/real date/);
  });

  it("asks for confirmation before storing something that looks like a card number", async () => {
    await expect(v.createRecord(record({ notes: "card 4111 1111 1111 1111" }))).rejects.toBeInstanceOf(NeedsConfirmationError);
    await expect(
      v.createRecord(record(), [{ label: "Card", value: "4111111111111111", requirePin: false, pinned: false }]),
    ).rejects.toThrow(NeedsConfirmationError);
    expect(await store.list("vault_records")).toHaveLength(0);

    const ok = await v.createRecord(record({ notes: "card 4111 1111 1111 1111", acknowledgeWarnings: true }));
    expect(ok.id).toBeTruthy();
  });

  it("never stores CVV/OTP fields, and warns on PIN/password labels", async () => {
    const r = await v.createRecord(record());
    await expect(v.addField(r.id, { label: "CVV", value: "123", requirePin: false, pinned: false, acknowledgeWarnings: true })).rejects.toBeInstanceOf(ValidationError);
    await expect(v.addField(r.id, { label: "ATM PIN", value: "1234", requirePin: false, pinned: false, acknowledgeWarnings: false })).rejects.toBeInstanceOf(NeedsConfirmationError);
  });

  it("updates fields, re-encrypting the value and refreshing the mask", async () => {
    const r = await v.createRecord(record(), [{ label: "Policy No.", value: "POL-0000-1111", requirePin: false, pinned: false }]);
    const [f] = (await v.getRecord(r.id)).fields;
    const updated = await v.updateField(f.id, { value: "POL-9999-2222", pinned: true, acknowledgeWarnings: false });
    expect(updated).toMatchObject({ masked: "•••• 2222", pinned: true, label: "Policy No." });
    expect(await v.revealField(f.id)).toBe("POL-9999-2222");
  });

  it("lists pinned fields with their record title, without values", async () => {
    const a = await v.createRecord(record({ title: "NIC" }), [{ label: "NIC No.", value: "199912345678", requirePin: false, pinned: true }]);
    await v.createRecord(record({ title: "Passport" }), [{ label: "Passport No.", value: "N1234567", requirePin: true, pinned: false }]);
    const pinned = await v.listPinned();
    expect(pinned).toHaveLength(1);
    expect(pinned[0]).toMatchObject({ recordId: a.id, recordTitle: "NIC", label: "NIC No.", masked: "•••• 5678" });
    expect(JSON.stringify(pinned)).not.toContain("199912345678");
  });

  it("stores attachments encrypted, strips EXIF, and returns the clean bytes", async () => {
    const r = await v.createRecord(record());
    const jpeg = jpegWithExif();
    const att = await v.addAttachment({ ownerType: "vault_record", ownerId: r.id, kind: "DOCUMENT", filename: "licence front.HEIC.jpg", bytes: jpeg });
    expect(att).toMatchObject({ contentType: "image/jpeg", filename: "licence front.HEIC.jpg" });

    const row = (await store.list("attachments"))[0];
    expect(row.filename).toMatch(/^enc:v1:/);
    expect(row.file_key).toMatch(/^enc:v1:/);
    const stored = await blobs.get(row.blob_id);
    expect(stored.includes(Buffer.from("JFIF"))).toBe(false); // encrypted at rest

    const { bytes, meta } = await v.getAttachment(att.id);
    expect(meta.id).toBe(att.id);
    expect(bytes.includes(Buffer.from("GPS"))).toBe(false);
    expect(bytes.includes(Buffer.from("JFIF"))).toBe(true);
    expect((await v.getRecord(r.id)).record.attachmentCount).toBe(1);
  });

  it("rejects unsupported, empty, oversized and orphan uploads", async () => {
    const r = await v.createRecord(record());
    const up = (bytes: Buffer, ownerId = r.id) => v.addAttachment({ ownerType: "vault_record", ownerId, kind: "DOCUMENT", filename: "x", bytes });
    await expect(up(Buffer.from("<html>"))).rejects.toThrow(/Only JPEG/);
    await expect(up(Buffer.alloc(0))).rejects.toThrow(/empty/);
    await expect(up(Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(4 * 1024 * 1024)]))).rejects.toThrow(/4 MB/);
    await expect(up(Buffer.from("%PDF-1.4"), "00000000-0000-4000-8000-000000000000")).rejects.toThrow(/not found/i);
  });

  it("detects tampering with a stored file", async () => {
    const r = await v.createRecord(record());
    const att = await v.addAttachment({ ownerType: "vault_record", ownerId: r.id, kind: "DOCUMENT", filename: "a.pdf", bytes: Buffer.from("%PDF-1.4 hello") });
    const row = (await store.list("attachments"))[0];
    const blob = await blobs.get(row.blob_id);
    blob[blob.length - 1] ^= 1;
    await blobs.remove(row.blob_id);
    // put() issues a new id; point the row at the tampered copy
    const tamperedId = await blobs.put(blob);
    await store.update("attachments", att.id, { blob_id: tamperedId });
    await expect(v.getAttachment(att.id)).rejects.toThrow(/integrity/);
  });

  it("deleting a record removes its fields and attachments", async () => {
    const r = await v.createRecord(record(), [{ label: "TIN", value: "123456789", requirePin: false, pinned: true }]);
    await v.addAttachment({ ownerType: "vault_record", ownerId: r.id, kind: "DOCUMENT", filename: "a.pdf", bytes: Buffer.from("%PDF-1.4") });
    await v.deleteRecord(r.id);
    expect(await v.listRecords()).toEqual([]);
    expect(await v.listPinned()).toEqual([]);
    expect(await store.list("attachments")).toEqual([]);
    expect((await store.list("attachments", { includeDeleted: true })).length).toBe(1);
  });
});

describe("helpers", () => {
  it("only shows a hint for values long enough to stay secret", () => {
    expect(maskHint("1234 5678 9012")).toBe("9012");
    expect(maskHint("N123456")).toBe("");
  });

  it("makes filenames safe and uses the sniffed extension", () => {
    expect(safeFilename('../../etc/"passwd".exe', "pdf")).toBe("_.._etc_passwd_.pdf");
    expect(safeFilename("Licence (front).HEIC", "jpg")).toBe("Licence (front).jpg");
    expect(safeFilename("", "png")).toBe("file.png");
  });
});

describe("field updates", () => {
  it("only changes the keys that were sent (pinning must not drop the PIN requirement)", () => {
    expect(fieldUpdate.parse({ pinned: true })).toEqual({ pinned: true, acknowledgeWarnings: false });
    expect(fieldUpdate.parse({ requirePin: true })).toEqual({ requirePin: true, acknowledgeWarnings: false });
  });
});
