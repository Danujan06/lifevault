"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, RefreshCw, XCircle } from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { errorMessage } from "@/features/vault/api";

interface ClaudeStatus {
  connected: boolean;
  createdAt: string;
  lastUsedAt: string;
  url: string;
}

const claudeKey = ["claude-connector"] as const;

function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground text-xs">{label}</p>
      <div className="flex gap-2">
        <Input readOnly value={value} aria-label={label} className="h-11 font-mono text-xs md:h-9" onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          aria-label={`Copy ${label.toLowerCase()}`}
          onClick={async () => {
            await navigator.clipboard.writeText(value).catch(() => undefined);
            toast.success("Copied");
          }}
        >
          <Copy />
        </Button>
      </div>
    </div>
  );
}

/** Connects LifeVault to Claude as a custom connector. The key is shown once; rotate or revoke any time. */
export function ClaudeCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: claudeKey, queryFn: () => api<ClaudeStatus>("/api/settings/claude") });
  const [fresh, setFresh] = useState<{ key: string; url: string } | null>(null);
  const connected = data?.connected;

  async function create() {
    if (connected && !confirm("Create a new key? Claude stops working with LifeVault until you paste the new one.")) return;
    try {
      setFresh(await api<{ key: string; url: string }>("/api/settings/claude", { method: "POST" }));
      await qc.invalidateQueries({ queryKey: claudeKey });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function revoke() {
    if (!confirm("Disconnect Claude? It loses access to LifeVault at once.")) return;
    try {
      await api("/api/settings/claude", { method: "DELETE" });
      setFresh(null);
      await qc.invalidateQueries({ queryKey: claudeKey });
      toast.success("Claude disconnected");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Card data-testid="claude-card">
      <CardHeader>
        <CardTitle>Claude</CardTitle>
        <CardDescription>
          Ask Claude (claude.ai, the Claude apps, Duet, Claude Code) what&apos;s due. Claude can read titles, dates and amounts (no amounts with minimal
          notifications on). It can never see secure fields, secure notes, PINs or attachments, and it can&apos;t change anything.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {connected && !fresh && (
          <p data-testid="claude-status">
            Connected since {formatDate(data!.createdAt)}. {data!.lastUsedAt ? `Last used ${formatDate(data!.lastUsedAt)} at ${new Date(data!.lastUsedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.` : "Not used yet."} The key isn&apos;t
            shown again; create a new one if you need it.
          </p>
        )}
        {fresh && (
          <div className="space-y-3" data-testid="claude-key">
            <p className="font-medium">Your connector key (shown once)</p>
            <CopyField label="Connector URL" value={fresh.url} />
            <CopyField label="Key" value={fresh.key} />
            <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-xs">
              <li>
                claude.ai: Customize → Connectors → Add custom connector. Paste the URL, and send the key as the header{" "}
                <code className="font-mono">Authorization: Bearer &lt;key&gt;</code>. Then it works in the Claude and Duet apps too.
              </li>
              <li>
                Claude Code:{" "}
                <code className="font-mono break-all">
                  claude mcp add --transport http lifevault {fresh.url} --header &quot;Authorization: Bearer &lt;key&gt;&quot;
                </code>
              </li>
              <li>Anyone with this key can read your LifeVault titles and dates, so keep it private. Disconnect here any time.</li>
            </ul>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant={connected ? "outline" : "default"} onClick={create}>
            {connected ? <RefreshCw /> : <KeyRound />}
            {connected ? "Create a new key" : "Connect Claude"}
          </Button>
          {connected && (
            <Button variant="ghost" className="text-destructive" onClick={revoke}>
              <XCircle />
              Disconnect
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
