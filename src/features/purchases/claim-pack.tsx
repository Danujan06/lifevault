"use client";

import { Loader2, PackageOpen } from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatIsoDate, formatMoney } from "@/lib/format";
import type { AttachmentDTO } from "@/features/vault/api";
import type { PurchaseItemDTO } from "./api";

/** What the shop or service centre asks for, as plain text. */
export function claimSummary(item: PurchaseItemDTO): string {
  const lines = [
    `Warranty claim: ${item.itemName}`,
    item.brand && `Brand: ${item.brand}`,
    item.model && `Model: ${item.model}`,
    item.serialNo && `Serial no.: ${item.serialNo}`,
    item.store && `Bought at: ${item.store}`,
    item.purchaseDate && `Purchase date: ${formatIsoDate(item.purchaseDate)}`,
    item.price && `Price: ${formatMoney(Number(item.price), item.currency)}`,
    item.warrantyMonths > 0 && `Warranty: ${item.warrantyMonths} months, until ${formatIsoDate(item.warrantyExpiry)}`,
  ];
  return lines.filter(Boolean).join("\n");
}

async function toFile(a: AttachmentDTO): Promise<File> {
  // thumb=1 only skips the "viewed" audit entry; it returns the full file.
  const res = await fetch(`/api/attachments/${a.id}?thumb=1`, { credentials: "same-origin", cache: "no-store" });
  if (!res.ok) throw new Error(`${a.filename}: ${res.status}`);
  return new File([await res.blob()], a.filename, { type: a.contentType });
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Everything a warranty claim needs in one go: the receipt, the warranty card and photos, and
 * a summary (item, model, serial, store, dates). Files are fetched first, then a second tap
 * opens the share sheet (Safari only shares straight from a tap). Where files can't be shared
 * (most desktops), they download instead.
 */
export function ClaimPackButton({ item, receipt, files }: { item: PurchaseItemDTO; receipt: AttachmentDTO[]; files: AttachmentDTO[] }) {
  const [pack, setPack] = useState<File[] | null>(null);
  const [busy, setBusy] = useState(false);
  const stored = [...receipt, ...files].filter((a) => a.kind !== "LINK");

  async function prepare() {
    setBusy(true);
    try {
      const fetched = await Promise.all(stored.map(toFile));
      const summary = new File([claimSummary(item)], `${item.itemName.replace(/[^\w -]+/g, "").trim() || "item"} - claim details.txt`, { type: "text/plain" });
      const all = [summary, ...fetched];
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: all })) {
        setPack(all);
      } else {
        all.forEach(download);
        toast.success(`Downloaded ${all.length} file${all.length === 1 ? "" : "s"} for the claim`);
      }
    } catch {
      toast.error("Couldn't gather the files. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!pack) return;
    try {
      await navigator.share({ files: pack, title: `Warranty claim: ${item.itemName}`, text: claimSummary(item) });
      setPack(null);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      toast.error("Couldn't share. Try again, or download the files from the viewer.");
    }
  }

  if (pack) {
    return (
      <Button onClick={share} data-testid="claim-pack-share">
        <PackageOpen />
        Share {pack.length} file{pack.length === 1 ? "" : "s"} now
      </Button>
    );
  }
  return (
    <Button variant="outline" onClick={prepare} disabled={busy} data-testid="claim-pack">
      {busy ? <Loader2 className="animate-spin" /> : <PackageOpen />}
      Claim pack{stored.length ? ` (${stored.length + 1} files)` : ""}
    </Button>
  );
}
