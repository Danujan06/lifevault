/**
 * Removes location/camera metadata from images before they are stored.
 * The browser already re-encodes photos (which drops EXIF); this is the server-side safety net.
 *
 * JPEG: drops APP1 (EXIF/XMP), APP12, APP13 (Photoshop/IPTC) and COM segments; keeps APP0/APP2 (ICC colour).
 * PNG:  drops eXIf, tEXt, iTXt, zTXt and tIME chunks.
 * WebP/PDF: returned unchanged (the client converts WebP photos to JPEG).
 */
export function stripImageMetadata(buf: Buffer, type: string): Buffer {
  if (type === "image/jpeg") return stripJpeg(buf);
  if (type === "image/png") return stripPng(buf);
  return buf;
}

const JPEG_DROP = new Set([0xe1, 0xec, 0xed, 0xfe]);

function stripJpeg(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const parts: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf; // not a well-formed marker stream; leave untouched
    const marker = buf[i + 1];
    if (marker === 0xda) {
      // Start of scan: the rest is compressed image data.
      parts.push(buf.subarray(i));
      return Buffer.concat(parts);
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(buf.subarray(i, i + 2));
      i += 2;
      continue;
    }
    const len = buf.readUInt16BE(i + 2);
    const end = i + 2 + len;
    if (len < 2 || end > buf.length) return buf;
    if (!JPEG_DROP.has(marker)) parts.push(buf.subarray(i, end));
    i = end;
  }
  return buf;
}

const PNG_DROP = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);

function stripPng(buf: Buffer): Buffer {
  if (buf.length < 8) return buf;
  const parts: Buffer[] = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString("ascii", i + 4, i + 8);
    const end = i + 12 + len;
    if (end > buf.length) return buf;
    if (!PNG_DROP.has(type)) parts.push(buf.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  return Buffer.concat(parts);
}
