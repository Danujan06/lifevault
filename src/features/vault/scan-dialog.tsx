"use client";

import { Camera, FileText, Loader2, Plus, X } from "@/components/icons";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_UPLOAD_BYTES } from "@/lib/image";
import { jpegsToPdf, type JpegPage } from "@/lib/jpeg-pdf";

interface Page {
  id: string;
  file: File;
  preview: string;
}

/** Decodes a photo (respecting its rotation) and re-encodes it as a JPEG page of at most `edge` px. */
async function toPage(file: File, edge: number, quality: number): Promise<JpegPage> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, edge / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * scale);
  const height = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), "image/jpeg", quality));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height };
}

/** Tries smaller pages until the PDF fits the 4 MB upload limit. */
async function buildPdf(files: File[]): Promise<Uint8Array> {
  for (const [edge, quality] of [
    [1800, 0.75],
    [1500, 0.65],
    [1200, 0.55],
    [1000, 0.5],
  ] as const) {
    const pages = [];
    for (const f of files) pages.push(await toPage(f, edge, quality));
    const pdf = jpegsToPdf(pages);
    if (pdf.length <= MAX_UPLOAD_BYTES) return pdf;
  }
  throw new Error("TOO_BIG");
}

/**
 * Scan a multi-page document: take (or pick) one photo per page, check them, and save them as
 * one PDF. The PDF then goes through the normal upload (which asks how to store it).
 */
export function ScanDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: (pdf: File) => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);

  /** Every close goes through here, so the previews are freed and the next scan starts empty. */
  function close() {
    pages.forEach((p) => URL.revokeObjectURL(p.preview));
    setPages([]);
    setName("");
    onOpenChange(false);
  }

  function add(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
    e.target.value = "";
    setPages((cur) => [...cur, ...files.map((file) => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) }))]);
  }

  function remove(id: string) {
    setPages((cur) => {
      const p = cur.find((x) => x.id === id);
      if (p) URL.revokeObjectURL(p.preview);
      return cur.filter((x) => x.id !== id);
    });
  }

  async function save() {
    if (!pages.length) return;
    setBusy(true);
    try {
      const pdf = await buildPdf(pages.map((p) => p.file));
      const base = name.trim().replace(/[\\/:*?"<>|]+/g, "") || `Scan ${new Date().toISOString().slice(0, 10)}`;
      const file = new File([pdf as BlobPart], `${base}.pdf`, { type: "application/pdf" });
      close();
      // Hand over once this dialog has closed: the upload opens its own "how to store" dialog,
      // which this one's closing would otherwise dismiss.
      setTimeout(() => onDone(file), 250);
    } catch (err) {
      toast.error(
        err instanceof Error && err.message === "TOO_BIG"
          ? "Too many pages for one file (4 MB). Split it into two scans."
          : "Couldn't read one of the photos. Remove it and take it again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && close()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" data-testid="scan-dialog">
        <DialogHeader>
          <DialogTitle>Scan a document</DialogTitle>
          <DialogDescription>Take one photo per page, flat and in good light. They&apos;re saved together as one PDF.</DialogDescription>
        </DialogHeader>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={add} />
        <input ref={pick} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={add} data-testid="scan-input" />

        {pages.length > 0 && (
          <ol className="grid grid-cols-3 gap-2" data-testid="scan-pages">
            {pages.map((p, i) => (
              <li key={p.id} className="bg-muted relative overflow-hidden rounded-lg border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.preview} alt={`Page ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
                <span className="bg-background/90 absolute bottom-1 left-1 rounded px-1.5 text-xs font-medium">{i + 1}</span>
                <button
                  type="button"
                  onClick={() => remove(p.id)}
                  className="bg-background/90 absolute top-1 right-1 flex size-8 items-center justify-center rounded-full"
                  aria-label={`Remove page ${i + 1}`}
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ol>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={pages.length ? "outline" : "default"} className="h-11 md:hidden" onClick={() => camera.current?.click()} disabled={busy}>
            <Camera />
            {pages.length ? "Next page" : "Take first page"}
          </Button>
          <Button type="button" variant="outline" className="h-11" onClick={() => pick.current?.click()} disabled={busy}>
            <Plus />
            Add photos
          </Button>
        </div>

        {pages.length > 0 && (
          <div className="space-y-1">
            <Label htmlFor="scan-name">File name (optional)</Label>
            <Input id="scan-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Lease agreement" className="h-11 md:h-9" />
          </div>
        )}

        <DialogFooter>
          <Button type="button" className="h-11" onClick={save} disabled={!pages.length || busy} data-testid="scan-save">
            {busy ? <Loader2 className="animate-spin" /> : <FileText />}
            {pages.length ? `Save ${pages.length} page${pages.length === 1 ? "" : "s"} as PDF` : "Save as PDF"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
