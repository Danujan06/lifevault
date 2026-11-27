import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptFile, encryptFile, newFileKey } from "@/server/crypto/file-crypto";
import { sniffType } from "@/server/files/sniff";
import { stripImageMetadata } from "@/server/files/strip-metadata";

/** Minimal JPEG: SOI, APP0 (JFIF), APP1 (Exif with fake GPS text), COM, DQT, SOS + data, EOI. */
export function jpegWithExif(): Buffer {
  const seg = (marker: number, body: Buffer) => {
    const len = Buffer.alloc(2);
    len.writeUInt16BE(body.length + 2);
    return Buffer.concat([Buffer.from([0xff, marker]), len, body]);
  };
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    seg(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "binary")),
    seg(0xe1, Buffer.from("Exif\0\0GPS 6.9271N 79.8612E", "binary")),
    seg(0xfe, Buffer.from("camera comment")),
    seg(0xdb, Buffer.alloc(65, 1)),
    seg(0xda, Buffer.from([0x01, 0x01, 0x00, 0x00, 0x3f, 0x00])),
    Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56]),
    Buffer.from([0xff, 0xd9]),
  ]);
}

function pngWithText(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", Buffer.alloc(13)),
    chunk("tEXt", Buffer.from("Location\0Colombo")),
    chunk("eXIf", Buffer.from("gps")),
    chunk("IDAT", Buffer.alloc(10, 7)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("sniffType", () => {
  it("recognises allowed types by content, not name", () => {
    expect(sniffType(jpegWithExif())).toBe("image/jpeg");
    expect(sniffType(pngWithText())).toBe("image/png");
    expect(sniffType(Buffer.from("%PDF-1.7\n..."))).toBe("application/pdf");
    expect(sniffType(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]))).toBe("image/webp");
    expect(sniffType(Buffer.from("<html><script>"))).toBeNull();
    expect(sniffType(Buffer.from("MZ\x90\x00"))).toBeNull();
  });
});

describe("stripImageMetadata", () => {
  it("removes EXIF/GPS and comments from JPEGs but keeps image data", () => {
    const src = jpegWithExif();
    const out = stripImageMetadata(src, "image/jpeg");
    expect(out.includes(Buffer.from("GPS"))).toBe(false);
    expect(out.includes(Buffer.from("camera comment"))).toBe(false);
    expect(out.includes(Buffer.from("JFIF"))).toBe(true);
    expect(out.subarray(out.length - 7).equals(Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9]))).toBe(true);
  });

  it("removes text and EXIF chunks from PNGs", () => {
    const out = stripImageMetadata(pngWithText(), "image/png");
    expect(out.includes(Buffer.from("Colombo"))).toBe(false);
    expect(out.includes(Buffer.from("eXIf"))).toBe(false);
    expect(out.includes(Buffer.from("IDAT"))).toBe(true);
    expect(out.includes(Buffer.from("IEND"))).toBe(true);
  });

  it("leaves malformed or other files untouched", () => {
    const junk = Buffer.from([0xff, 0xd8, 0x00, 0x01, 0x02]);
    expect(stripImageMetadata(junk, "image/jpeg")).toBe(junk);
    const pdf = Buffer.from("%PDF-1.4");
    expect(stripImageMetadata(pdf, "application/pdf")).toBe(pdf);
  });
});

describe("file encryption", () => {
  it("round-trips with the file key and is bound to the attachment id", () => {
    const key = newFileKey();
    const data = randomBytes(50_000);
    const blob = encryptFile(data, key, "attachments:blob:a1");
    expect(blob[0]).toBe(1);
    expect(blob.includes(data.subarray(0, 32))).toBe(false);
    expect(decryptFile(blob, key, "attachments:blob:a1").equals(data)).toBe(true);
    expect(() => decryptFile(blob, key, "attachments:blob:a2")).toThrow();
    expect(() => decryptFile(blob, newFileKey(), "attachments:blob:a1")).toThrow();
  });
});
