"use client";

/**
 * Prepares a file for upload in the browser:
 *  - photos (JPEG/PNG/WebP/HEIC) are decoded, resized to at most 2560px and re-encoded as JPEG.
 *    Re-encoding drops EXIF/GPS metadata and converts iPhone HEIC photos.
 *  - PDFs pass through unchanged.
 * Anything still over 4 MB is rejected with a friendly message.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_EDGE = 2560;

export class UploadPrepError extends Error {}

function isPdf(f: File) {
  return f.type === "application/pdf" || /\.pdf$/i.test(f.name);
}

function isImage(f: File) {
  return f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new UploadPrepError("Couldn't convert the photo"))), "image/jpeg", quality),
  );
}

export async function prepareUpload(file: File): Promise<File> {
  if (isPdf(file)) {
    if (file.size > MAX_UPLOAD_BYTES) throw new UploadPrepError(`"${file.name}" is over 4 MB. Compress the PDF and try again.`);
    return file;
  }
  if (!isImage(file)) throw new UploadPrepError(`"${file.name}" isn't a photo or PDF.`);

  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    throw new UploadPrepError(
      /\.(heic|heif)$/i.test(file.name)
        ? "This browser can't read HEIC photos. Upload it from the iPhone, or export it as JPEG first."
        : `Couldn't read "${file.name}" as an image.`,
    );
  }

  const w = "naturalWidth" in source ? source.naturalWidth : source.width;
  const h = "naturalHeight" in source ? source.naturalHeight : source.height;
  const base = file.name.replace(/\.[^.]+$/, "") || "photo";

  for (const [edge, quality] of [
    [MAX_EDGE, 0.82],
    [2048, 0.75],
    [1600, 0.7],
  ] as const) {
    const scale = Math.min(1, edge / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new UploadPrepError("Your browser couldn't process the photo");
    ctx.fillStyle = "#fff"; // transparent PNGs become white, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await toJpeg(canvas, quality);
    if (blob.size <= MAX_UPLOAD_BYTES) {
      if ("close" in source) source.close();
      return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
    }
  }
  throw new UploadPrepError(`"${file.name}" is too large even after compression.`);
}
