"use client";

import { Laptop, Lock, LogOut, Moon, ShieldOff, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RequiredMark } from "@/components/form-bits";
import { PinInput } from "@/components/pin-input";
import { lockNow } from "@/components/shell/idle-lock";
import { isIos, isStandalone } from "@/components/shell/install-hint";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { api, ApiRequestError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CalendarFeedCard } from "@/features/notifications/calendar-feed-card";
import { NotificationsCard } from "@/features/notifications/notifications-card";

interface Props {
  email: string;
  storeKind: "memory" | "sheets";
  idleMinutes: number;
  timezone: string;
  currency: string;
}

export function SettingsClient({ email, storeKind, idleMinutes, timezone, currency }: Props) {
  const pathname = usePathname();
  return (
    <div className="space-y-4">
      <NotificationsCard />
      <CalendarFeedCard />
      <AppearanceCard />
      <PinCard idleMinutes={idleMinutes} />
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
              window.location.replace("/login");
            }}
          >
            <ShieldOff />
            Sign out everywhere
          </Button>
        </CardContent>
      </Card>
      <InstallCard />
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

function PinCard({ idleMinutes }: { idleMinutes: number }) {
  const [busy, setBusy] = useState(false);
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
        <CardDescription>
          Locks after {idleMinutes} minutes without activity, or when you come back after 30 seconds away. Five wrong PINs sign
          you out.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} method="post" className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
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
            Change PIN
          </Button>
        </form>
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
