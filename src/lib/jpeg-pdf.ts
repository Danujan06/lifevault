/**
 * Builds a PDF from JPEG pages, one image per page, with no dependencies. Each page is the
 * A4 width (595 pt) with the height following the photo, so nothing is cropped or stretched.
 * JPEG data is embedded as-is (DCTDecode), so the PDF is about the size of the photos.
 */
export interface JpegPage {
  bytes: Uint8Array;
  width: number; // pixels
  height: number; // pixels
}

const PAGE_WIDTH_PT = 595;

export function jpegsToPdf(pages: JpegPage[]): Uint8Array {
  if (!pages.length) throw new Error("No pages");
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (c: Uint8Array | string) => {
    const b = typeof c === "string" ? enc.encode(c) : c;
    chunks.push(b);
    length += b.length;
  };
  const obj = (n: number, body: string | (() => void)) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    if (typeof body === "string") push(body);
    else body();
    push("\nendobj\n");
  };

  // Objects: 1 catalog, 2 pages, then per page i: page (3+3i), content (4+3i), image (5+3i).
  const pageIds = pages.map((_, i) => 3 + 3 * i);
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  pages.forEach((p, i) => {
    const [pageId, contentId, imageId] = [3 + 3 * i, 4 + 3 * i, 5 + 3 * i];
    const w = PAGE_WIDTH_PT;
    const h = Math.round((p.height / p.width) * PAGE_WIDTH_PT * 100) / 100;
    obj(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im${i} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im${i} Do Q`;
    obj(contentId, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    obj(imageId, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`);
      push(p.bytes);
      push("\nendstream");
    });
  });

  const count = 3 + 3 * pages.length;
  const xref = length;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
