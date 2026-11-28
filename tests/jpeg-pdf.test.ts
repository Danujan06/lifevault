import { describe, expect, it } from "vitest";
import { jpegsToPdf } from "@/lib/jpeg-pdf";

const fakeJpeg = (n: number) => new Uint8Array([0xff, 0xd8, ...Array.from({ length: n }, (_, i) => i % 256), 0xff, 0xd9]);

describe("jpegsToPdf", () => {
  it("makes one page per photo, with a valid xref pointing at every object", () => {
    const pdf = jpegsToPdf([
      { bytes: fakeJpeg(100), width: 1200, height: 1600 },
      { bytes: fakeJpeg(50), width: 1600, height: 1200 },
    ]);
    const text = new TextDecoder("latin1").decode(pdf);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Count 2");
    expect(text).toContain("/MediaBox [0 0 595 793.33]"); // portrait follows the photo
    expect(text).toContain("/MediaBox [0 0 595 446.25]"); // landscape
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);

    // Byte offsets in the xref land exactly on "n 0 obj".
    const startxref = Number(text.match(/startxref\n(\d+)/)![1]);
    const xrefText = new TextDecoder().decode(pdf.slice(startxref));
    expect(xrefText.startsWith("xref\n0 9\n")).toBe(true);
    const entries = [...xrefText.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(8);
    entries.forEach((off, i) => {
      expect(new TextDecoder().decode(pdf.slice(off, off + 12)).startsWith(`${i + 1} 0 obj`)).toBe(true);
    });
  });
});
