"use client";

import { Download, ExternalLink, Loader2, Share2, X } from "@/components/icons";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { AttachmentDTO } from "./api";

type Viewable = Pick<AttachmentDTO, "id" | "filename" | "contentType">;

/**
 * Full-screen viewer for a saved photo or PDF, inside the app. Opening files in a new tab left
 * the iPhone Home Screen app with no way back; here there's always a Close button (and Esc).
 * Share sends the file itself (Mail, WhatsApp, Files…) where the device can share files;
 * Download is always there.
 */
export function AttachmentViewer({ attachment, onClose }: { attachment: Viewable | null; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const url = attachment ? `/api/attachments/${attachment.id}` : "";
  const isPdf = attachment?.contentType === "application/pdf";

  // Fetch the file once when opened, so Share can run straight from the tap (Safari needs that).
  useEffect(() => {
    if (!attachment) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFile(null);
    setLoaded(false);
    setCanShare(false);
    // thumb=1: the view itself is already logged by the image/PDF request.
    fetch(`/api/attachments/${attachment.id}?thumb=1`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => {
        if (cancelled) return;
        const f = new File([blob], attachment.filename, { type: attachment.contentType });
        setFile(f);
        setCanShare(typeof navigator.canShare === "function" && navigator.canShare({ files: [f] }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [attachment]);

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: file.name });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return; // closed the share sheet
      toast.error("Couldn't share this file. Download it and share from your device.");
    }
  }

  return (
    <DialogPrimitive.Root open={attachment !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex flex-col bg-black text-white outline-none"
          data-testid="attachment-viewer"
          aria-describedby={undefined}
        >
          <div className="pt-safe flex shrink-0 items-center gap-1 bg-black/80 pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(0.5rem,env(safe-area-inset-left))]">
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon" className="size-11 text-white hover:bg-white/10 hover:text-white" aria-label="Close">
                <X className="size-6" />
              </Button>
            </DialogPrimitive.Close>
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-sm font-medium">{attachment?.filename}</DialogPrimitive.Title>
            {canShare && (
              <Button variant="ghost" size="icon" className="size-11 text-white hover:bg-white/10 hover:text-white" onClick={share} aria-label="Share">
                <Share2 />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="size-11 text-white hover:bg-white/10 hover:text-white" asChild>
              <a href={`${url}?download=1`} download={attachment?.filename} aria-label="Download">
                <Download />
              </a>
            </Button>
            <Button variant="ghost" size="icon" className="hidden size-11 text-white hover:bg-white/10 hover:text-white md:inline-flex" asChild>
              <a href={url} target="_blank" rel="noopener" aria-label="Open in a new tab" title="Open in a new tab">
                <ExternalLink />
              </a>
            </Button>
          </div>
          <div className="pb-safe relative min-h-0 flex-1 overflow-auto">
            {attachment && !loaded && (
              <div className="absolute inset-0 flex items-center justify-center">
                <Loader2 className="size-8 animate-spin opacity-70" />
              </div>
            )}
            {attachment &&
              (isPdf ? (
                <iframe key={url} src={url} title={attachment.filename} className="h-full w-full bg-white" onLoad={() => setLoaded(true)} />
              ) : (
                // Authenticated, decrypted on request; next/image can't optimise private files.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={url}
                  src={url}
                  alt={attachment.filename}
                  onLoad={() => setLoaded(true)}
                  onError={() => setLoaded(true)}
                  className="mx-auto h-full w-full touch-pinch-zoom object-contain"
                />
              ))}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
