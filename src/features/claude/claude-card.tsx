"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, RefreshCw, XCircle } from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cancelClipboardClear } from "@/lib/clipboard";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { errorMessage } from "@/features/vault/api";

type Category = "bills" | "purchases" | "todos" | "memos";
type Categories = Record<Category, boolean>;

interface ClaudeStatus {
  connected: boolean;
  expired: boolean;
  enabled: boolean;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  categories: Categories;
  activity: { at: string; tool: string; count: number; masked: number; failed: boolean }[];
  url: string;
}

const CATEGORY_LABELS: { key: Category; label: string; hint: string }[] = [
  { key: "bills", label: "Bills and renewals", hint: "Utilities, loans, insurance, subscriptions" },
  { key: "purchases", label: "Warranties and returns", hint: "Purchase item names and stores" },
  { key: "todos", label: "To-dos", hint: "To-do titles" },
  { key: "memos", label: "Memos", hint: "Memo titles, never the secure text" },
];

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const TOOL_NAMES: Record<string, string> = { get_today: "Checked what's due" };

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
            await navigator.clipboard.writeText(value).then(cancelClipboardClear, () => undefined);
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

  async function setCategory(key: Category, on: boolean) {
    if (!data) return;
    const categories = { ...data.categories, [key]: on };
    qc.setQueryData<ClaudeStatus>(claudeKey, { ...data, categories });
    try {
      await api("/api/settings/claude", { method: "PUT", body: { categories } });
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await qc.invalidateQueries({ queryKey: claudeKey });
  }

  async function setEnabled(enabled: boolean) {
    if (!data) return;
    qc.setQueryData<ClaudeStatus>(claudeKey, { ...data, enabled });
    try {
      await api("/api/settings/claude", { method: "PATCH", body: { enabled } });
      toast.success(enabled ? "Claude can read LifeVault again" : "Claude is turned off");
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await qc.invalidateQueries({ queryKey: claudeKey });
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
          Ask Claude (claude.ai, the Claude apps, Duet, Claude Code) what&apos;s due. Claude can read titles, dates and amounts of the kinds of items you
          allow below (no amounts with minimal notifications on). It can never see anything from your vault (documents, secret numbers,
          files), secure memo text, PINs or attachments, and it can&apos;t change anything. Don&apos;t type passwords or PINs into titles.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {connected && (
          <div className="flex items-center justify-between gap-3 rounded-md border p-3" data-testid="claude-switch">
            <span>
              <span className="font-medium">Allow Claude to read LifeVault</span>
              <span className="text-muted-foreground block text-xs">
                {data!.enabled
                  ? "On. Turn it off to cut Claude off at once and keep the key."
                  : "Off. Claude can't read anything until you turn it back on. The key still expires after 30 days without use."}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={data!.enabled}
              aria-label="Allow Claude to read LifeVault"
              onClick={() => setEnabled(!data!.enabled)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                data!.enabled ? "bg-primary" : "bg-muted-foreground/30"
              }`}
            >
              <span className={`bg-background inline-block size-5 rounded-full shadow transition-transform ${data!.enabled ? "translate-x-6" : "translate-x-1"}`} />
            </button>
          </div>
        )}
        {connected && !fresh && (
          <p data-testid="claude-status">
            Connected since {formatDate(data!.createdAt)}{data!.enabled ? "" : ", but turned off for now"}. {data!.lastUsedAt ? `Last used ${formatDate(data!.lastUsedAt)} at ${timeOf(data!.lastUsedAt)}.` : "Not used yet."} The key isn&apos;t
            shown again; create a new one if you need it.
            {data!.expiresAt && (
              <span className="text-muted-foreground block text-xs">
                For safety the key stops working if Claude doesn&apos;t use it for 30 days (now: {formatDate(data!.expiresAt)}).
              </span>
            )}
          </p>
        )}
        {!connected && data?.expired && !fresh && (
          <p data-testid="claude-expired">
            The key expired because Claude didn&apos;t use it for 30 days, so Claude can no longer read LifeVault. Connect again to make a new one.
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
        {data && (
          <fieldset className="space-y-2" data-testid="claude-categories">
            <legend className="mb-1 font-medium">What Claude can see</legend>
            {CATEGORY_LABELS.map(({ key, label, hint }) => (
              <label key={key} className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={data.categories[key]}
                  onChange={(e) => setCategory(key, e.target.checked)}
                  className="accent-primary mt-0.5 size-4"
                />
                <span>
                  {label}
                  <span className="text-muted-foreground block text-xs">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {connected && data!.activity.length > 0 && (
          <div className="space-y-1" data-testid="claude-activity">
            <p className="font-medium">Recent activity</p>
            <ul className="text-muted-foreground space-y-0.5 text-xs">
              {data!.activity.map((a) => (
                <li key={a.at + a.tool}>
                  {formatDate(a.at)} {timeOf(a.at)} · {TOOL_NAMES[a.tool] ?? a.tool}
                  {a.failed ? " · failed" : ` · ${a.count} item${a.count === 1 ? "" : "s"}`}
                  {a.masked > 0 && <span className="text-destructive"> · {a.masked} secret-looking value{a.masked === 1 ? "" : "s"} hidden</span>}
                </li>
              ))}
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
