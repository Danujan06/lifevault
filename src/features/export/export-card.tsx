"use client";

import { Download, Loader2 } from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { PinInput } from "@/components/pin-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { api, ApiRequestError } from "@/lib/api";
import { todayIso } from "@/lib/format";
import { makeZip, type ZipEntry } from "@/lib/zip";

interface ExportFile {
  id: string;
  ownerType: string;
  ownerId: string;
  kind: string;
  filename: string;
  contentType: string;
  url: string;
}

const README = (withSecrets: boolean) => `LifeVault export

data.json   everything as JSON: documents (vault), memos, bills and loans (obligations),
            payments, purchases with their items, to-dos, and the list of files.
files/      every stored photo and PDF, in a folder per kind of owner
            (vault_record, memo, payment, invoice, purchase_item). Each file's owner is in
            data.json under "files". Saved web links are listed there too (no file).

${withSecrets ? "THIS EXPORT CONTAINS YOUR SECRET NUMBERS AND SECURE NOTES IN PLAIN TEXT.\nKeep it somewhere safe (an encrypted drive or password manager) and delete stray copies." : "Secret numbers and secure notes were left out (they stay encrypted in LifeVault)."}
`;

const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 120) || "file";

/**
 * Settings: download everything as a ZIP, built in the browser (no file passes through the
 * server twice, and no response hits the hosting size limit). PIN required; secrets optional.
 */
export function ExportCard() {
  const [open, setOpen] = useState(false);
  const [withSecrets, setWithSecrets] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const pin = String(new FormData(e.currentTarget).get("pin") ?? "");
    if (pin.length < 4) return toast.error("Enter your PIN.");
    setProgress("Gathering your data…");
    try {
      const data = await api<{ files: ExportFile[] } & Record<string, unknown>>("/api/export", { method: "POST", body: { pin, includeSecrets: withSecrets } });
      const enc = new TextEncoder();
      const entries: ZipEntry[] = [
        { name: "README.txt", data: enc.encode(README(withSecrets)) },
        { name: "data.json", data: enc.encode(JSON.stringify(data, null, 2)) },
      ];
      const stored = data.files.filter((f) => f.kind !== "LINK");
      const used = new Set<string>();
      let failed = 0;
      for (const [i, f] of stored.entries()) {
        setProgress(`Downloading files ${i + 1} of ${stored.length}…`);
        const res = await fetch(`/api/attachments/${f.id}?thumb=1`, { credentials: "same-origin", cache: "no-store" });
        if (!res.ok) {
          failed++;
          continue;
        }
        let name = `files/${f.ownerType}/${safe(f.filename)}`;
        for (let n = 2; used.has(name); n++) name = `files/${f.ownerType}/${n}-${safe(f.filename)}`;
        used.add(name);
        entries.push({ name, data: new Uint8Array(await res.arrayBuffer()) });
      }
      setProgress("Making the ZIP…");
      const blob = new Blob([makeZip(entries) as BlobPart], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lifevault-export-${todayIso()}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success(failed ? `Exported, but ${failed} file${failed === 1 ? "" : "s"} couldn't be downloaded` : "Export downloaded");
      setOpen(false);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "WRONG_PIN") {
        const left = Number(err.extra.attemptsLeft ?? 0);
        toast.error(`Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left before you're signed out.`);
      } else if (err instanceof ApiRequestError && err.code === "SIGNED_OUT") {
        window.location.replace("/login");
      } else {
        toast.error(err instanceof ApiRequestError ? err.message : "Export failed. Check your connection and try again.");
      }
    } finally {
      setProgress(null);
    }
  }

  return (
    <Card data-testid="export-card">
      <CardHeader>
        <CardTitle>Export everything</CardTitle>
        <CardDescription>A ZIP with all your records as data.json and every stored photo and PDF, for your own backup.</CardDescription>
      </CardHeader>
      <CardContent>
        {!open ? (
          <Button variant="outline" className="h-11" onClick={() => setOpen(true)}>
            <Download />
            Export…
          </Button>
        ) : (
          <form onSubmit={run} className="space-y-4">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="accent-primary mt-0.5 size-4" checked={withSecrets} onChange={(e) => setWithSecrets(e.target.checked)} />
              <span>
                Include secret numbers and secure notes <span className="text-muted-foreground">(in plain text: keep the ZIP somewhere safe)</span>
              </span>
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <div className="space-y-2">
                <Label htmlFor="export-pin">Confirm with your PIN</Label>
                <PinInput id="export-pin" name="pin" className="h-11 text-lg" />
              </div>
              <Button type="submit" className="h-11" disabled={progress !== null}>
                {progress ? <Loader2 className="animate-spin" /> : <Download />}
                {progress ? "Exporting…" : "Download ZIP"}
              </Button>
              <Button type="button" variant="ghost" className="h-11" onClick={() => setOpen(false)} disabled={progress !== null}>
                Cancel
              </Button>
            </div>
            {progress && (
              <p className="text-muted-foreground text-sm" role="status">
                {progress}
              </p>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
