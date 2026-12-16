"use client";

import { ChevronRight, Laptop, Lock, LogOut, Moon, ScanFace, ShieldOff, Smartphone, Sun, Timer, Trash2 } from "@/components/icons";
import { useTheme } from "next-themes";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RequiredMark, selectClass } from "@/components/form-bits";
import { PinInput } from "@/components/pin-input";
import { lockNow } from "@/components/shell/idle-lock";
import { isIos, isStandalone } from "@/components/shell/install-hint";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { api, ApiRequestError } from "@/lib/api";
import { clearAllDrafts } from "@/lib/use-form-draft";
import { addFaceId, biometricName, canUseFaceId, devicePasskeyId, forgetDevicePasskey, prepareFaceId, type RegOptions } from "@/lib/passkey";
import { formatIsoDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CalendarFeedCard } from "@/features/notifications/calendar-feed-card";
import { ClaudeCard } from "@/features/claude/claude-card";
import { NotificationsCard } from "@/features/notifications/notifications-card";
import { ExportCard } from "@/features/export/export-card";
import { ExchangeRatesCard } from "@/features/fx/exchange-rates-card";

interface Props {
  email: string;
  storeKind: "memory" | "sheets";
  timezone: string;
  currency: string;
}

export function SettingsClient({ email, storeKind, timezone, currency }: Props) {
  const pathname = usePathname();
  return (
    <div className="space-y-4">
      <NotificationsCard />
      <ExchangeRatesCard />
      <AppearanceCard />
      <AutoLockCard />
      <FaceIdCard />
      <PinCard />
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>Signed in with Google as {email}.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={() => lockNow(pathname)}>
            <Lock />
            Lock now
          </Button>
          <Button
            variant="outline"
            onClick={async () => {
              await api("/api/auth/logout", { method: "POST" });
              clearAllDrafts();
              window.location.replace("/login");
            }}
          >
            <LogOut />
            Sign out
          </Button>
          <Button
            variant="outline"
            className="text-destructive"
            onClick={async () => {
              if (!confirm("Sign out on every device, including this one?")) return;
              await api("/api/auth/logout?everywhere=1", { method: "POST" });
              clearAllDrafts();
              window.location.replace("/login");
            }}
          >
            <ShieldOff />
            Sign out everywhere
          </Button>
        </CardContent>
      </Card>
      <ExportCard />
      <InstallCard />
      <details className="group" data-testid="advanced-settings">
        <summary className="text-muted-foreground hover:text-foreground flex h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium">
          <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
          Advanced: calendar feed and Claude
        </summary>
        <div className="space-y-4 pt-2">
          <CalendarFeedCard />
          <ClaudeCard />
        </div>
      </details>
      <Card>
        <CardHeader>
          <CardTitle>About</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <span>Data store</span>
          <span className="text-foreground">{storeKind === "sheets" ? "Google Sheets" : "In-memory (dev only, resets on restart)"}</span>
          <span>Timezone</span>
          <span className="text-foreground">{timezone}</span>
          <span>Currency</span>
          <span className="text-foreground">{currency}</span>
          <span>Date format</span>
          <span className="text-foreground">DD/MM/YYYY</span>
        </CardContent>
      </Card>
    </div>
  );
}

function AppearanceCard() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // The theme is only known on the client; avoid a hydration mismatch.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  const options = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Laptop },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
      </CardHeader>
      <CardContent>
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
          {options.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mounted && theme === value}
              onClick={() => setTheme(value)}
              className={cn(
                "flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium",
                mounted && theme === value ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function PinCard() {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  // Uncontrolled inputs (see unlock form): typing before hydration isn't lost.
  const [ready, setReady] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setReady(true), []);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const currentPin = String(form.get("currentPin") ?? "");
    const pin = String(form.get("pin") ?? "");
    if (currentPin.length < 4) return toast.error("Enter your current PIN.");
    if (!/^\d{4,6}$/.test(pin)) return toast.error("New PIN must be 4 to 6 digits.");
    setBusy(true);
    try {
      await api("/api/pin", { method: "PUT", body: { pin, currentPin } });
      toast.success("PIN changed");
      formEl.reset();
      setEditing(false);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Couldn't change the PIN");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>PIN lock</CardTitle>
        <CardDescription>Unlocks LifeVault when it locks (see Auto-lock). Five wrong PINs sign you out.</CardDescription>
      </CardHeader>
      <CardContent>
        {!editing ? (
          <Button variant="outline" className="h-11" onClick={() => setEditing(true)}>
            Change PIN
          </Button>
        ) : (
        <form onSubmit={save} method="post" className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <div className="space-y-2">
            <Label htmlFor="current-pin">
              Current PIN
              <RequiredMark />
            </Label>
            <PinInput id="current-pin" name="currentPin" className="h-11 text-lg" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-pin">
              New PIN
              <RequiredMark />
            </Label>
            <PinInput id="new-pin" name="pin" className="h-11 text-lg" />
          </div>
          <Button type="submit" className="h-11" disabled={!ready || busy}>
            Save new PIN
          </Button>
          <Button type="button" variant="ghost" className="h-11" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
        )}
      </CardContent>
    </Card>
  );
}

interface PasskeyRow {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string;
}

/** Face ID / fingerprint unlock instead of the PIN. Offered on phones and tablets only. */
function FaceIdCard() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [list, setList] = useState<PasskeyRow[]>([]);
  const [mine, setMine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askPin, setAskPin] = useState(false);
  const [prepared, setPrepared] = useState<RegOptions | null>(null);
  const name = typeof window === "undefined" ? "Face ID" : biometricName();

  async function load() {
    const r = await api<{ passkeys: PasskeyRow[] }>("/api/passkeys");
    setList(r.passkeys);
    const id = devicePasskeyId();
    if (id && !r.passkeys.some((p) => p.id === id)) forgetDevicePasskey();
    setMine(id && r.passkeys.some((p) => p.id === id) ? id : null);
  }

  useEffect(() => {
    void canUseFaceId().then((ok) => {
      setSupported(ok);
      return load();
    }).catch(() => {});
  }, []);

  function failed(err: unknown) {
    if (err instanceof ApiRequestError) toast.error(err.code === "WRONG_PIN" ? "Wrong PIN" : err.message);
    else if (err instanceof Error && (err.name === "NotAllowedError" || err.name === "AbortError")) toast.error(`${name} was cancelled`);
    else if (err instanceof Error && err.name === "InvalidStateError") toast.error(`${name} is already set up on this device`);
    else toast.error(`Couldn't turn on ${name}`);
  }

  /** Step 1: check the PIN and get a challenge. */
  async function checkPin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const pin = String(new FormData(e.currentTarget).get("pin") ?? "");
    if (pin.length < 4) return toast.error("Enter your PIN.");
    setBusy(true);
    try {
      setPrepared(await prepareFaceId(pin));
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  }

  /** Step 2: the tap that shows the Face ID prompt. */
  async function turnOn() {
    if (!prepared) return;
    setBusy(true);
    try {
      const ua = navigator.userAgent;
      const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android phone" : "This device";
      await addFaceId(prepared, device);
      toast.success(`${name} is on. Use it next time LifeVault locks.`);
      setAskPin(false);
      await load();
    } catch (err) {
      failed(err);
    } finally {
      setPrepared(null);
      setBusy(false);
    }
  }

  async function remove(p: PasskeyRow) {
    if (!confirm(p.id === mine ? `Turn off ${name} on this device? You'll unlock with your PIN.` : `Remove "${p.name}"? It won't be able to unlock LifeVault.`)) return;
    try {
      await api("/api/passkeys", { method: "DELETE", body: { id: p.id } });
      if (p.id === mine) forgetDevicePasskey();
      toast.success("Removed");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Couldn't remove it");
    }
  }

  if (supported === null) return null;
  if (!supported && list.length === 0) return null;

  return (
    <Card data-testid="faceid-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ScanFace className="text-primary size-5" />
          {supported ? `Unlock with ${name}` : "Face ID devices"}
        </CardTitle>
        <CardDescription>
          {supported
            ? `Unlock with ${name} instead of typing your PIN. Your PIN still works, and is needed if ${name} fails.`
            : "Phones that can unlock LifeVault with Face ID. Set it up from the phone."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {list.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {p.name}
                    {p.id === mine && <span className="text-primary ml-2 text-xs">This device</span>}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Added {formatIsoDate(p.createdAt.slice(0, 10))}
                    {p.lastUsedAt && ` · last used ${formatIsoDate(p.lastUsedAt.slice(0, 10))}`}
                  </p>
                </div>
                <Button variant="ghost" size="icon" className="size-10" onClick={() => remove(p)} aria-label={`Remove ${p.name}`}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {supported && !mine && !askPin && (
          <Button className="h-11" onClick={() => setAskPin(true)}>
            <ScanFace />
            Turn on {name}
          </Button>
        )}
        {supported && !mine && askPin && prepared && (
          <Button className="h-11" onClick={turnOn} disabled={busy} data-testid="faceid-confirm">
            <ScanFace />
            {busy ? "Waiting…" : `Use ${name} now`}
          </Button>
        )}
        {supported && !mine && askPin && !prepared && (
          <form onSubmit={checkPin} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="faceid-pin">Confirm with your PIN</Label>
              <PinInput id="faceid-pin" name="pin" className="h-11 text-lg" autoFocus />
            </div>
            <Button type="submit" className="h-11" disabled={busy}>
              {busy ? "Waiting…" : "Continue"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

type LockProfile = { idleMinutes: number; awaySeconds: number };
type LockSettings = { phone: LockProfile; computer: LockProfile };

const IDLE_OPTIONS = [1, 2, 5, 10, 15, 30, 60].map((m) => ({ value: m, label: m === 60 ? "1 hour" : `${m} minute${m === 1 ? "" : "s"}` }));
const AWAY_OPTIONS = [
  { value: 0, label: "As soon as I leave" },
  { value: 30, label: "After 30 seconds" },
  { value: 60, label: "After 1 minute" },
  { value: 300, label: "After 5 minutes" },
  { value: 900, label: "After 15 minutes" },
  { value: -1, label: "Never (idle time only)" },
];

/** Auto-lock times, set separately for phones and computers. */
function AutoLockCard() {
  const [data, setData] = useState<{ settings: LockSettings; thisDevice: keyof LockSettings } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ settings: LockSettings; thisDevice: keyof LockSettings }>("/api/settings/lock").then(setData).catch(() => {});
  }, []);

  async function change(kind: keyof LockSettings, field: keyof LockProfile, value: number) {
    if (!data) return;
    const settings = { ...data.settings, [kind]: { ...data.settings[kind], [field]: value } };
    const before = data;
    setData({ ...data, settings });
    setSaving(true);
    try {
      setData(await api<{ settings: LockSettings; thisDevice: keyof LockSettings }>("/api/settings/lock", { method: "PUT", body: settings }));
      toast.success(kind === data.thisDevice ? "Saved. Applies on this device now." : `Saved. Applies on your ${kind} next time it unlocks.`);
    } catch (err) {
      setData(before);
      toast.error(err instanceof ApiRequestError ? err.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card data-testid="autolock-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Timer className="text-primary size-5" />
          Auto-lock
        </CardTitle>
        <CardDescription>When LifeVault locks itself and asks for your PIN or Face ID. Phones and computers are set separately.</CardDescription>
      </CardHeader>
      <CardContent>
        {!data ? (
          <p className="text-muted-foreground text-sm">Loading…</p>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            {(["phone", "computer"] as const).map((kind) => {
              const Icon = kind === "phone" ? Smartphone : Laptop;
              return (
                <fieldset key={kind} className="space-y-3" disabled={saving}>
                  <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
                    <Icon className="size-4" />
                    {kind === "phone" ? "Phone & tablet" : "Computer"}
                    {data.thisDevice === kind && <span className="text-primary text-xs">This device</span>}
                  </legend>
                  <div className="space-y-1">
                    <Label htmlFor={`${kind}-idle`}>Lock when I haven&apos;t touched it for</Label>
                    <select
                      id={`${kind}-idle`}
                      className={selectClass}
                      value={data.settings[kind].idleMinutes}
                      onChange={(e) => change(kind, "idleMinutes", Number(e.target.value))}
                    >
                      {IDLE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${kind}-away`}>Lock when I switch away from the app</Label>
                    <select
                      id={`${kind}-away`}
                      className={selectClass}
                      value={data.settings[kind].awaySeconds}
                      onChange={(e) => change(kind, "awaySeconds", Number(e.target.value))}
                    >
                      {AWAY_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </fieldset>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function InstallCard() {
  const [info, setInfo] = useState<{ ios: boolean; standalone: boolean } | null>(null);
  // Device detection only works in the browser.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setInfo({ ios: isIos(), standalone: isStandalone() }), []);
  if (!info) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Install as an app</CardTitle>
        <CardDescription>
          {info.standalone
            ? "You're using the installed app."
            : info.ios
              ? "In Safari, tap Share, then Add to Home Screen. Notifications only work from the Home Screen app."
              : "In Edge or Chrome, use the install icon in the address bar (or menu → Apps → Install LifeVault)."}
        </CardDescription>
      </CardHeader>
    </Card>
  );
}
