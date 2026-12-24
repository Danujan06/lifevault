"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Copy, RefreshCw, XCircle } from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cancelClipboardClear } from "@/lib/clipboard";
import { api } from "@/lib/api";
import { formatIsoDate } from "@/lib/format";
import { errorMessage } from "@/features/vault/api";
import { notifKey, useNotificationSettings } from "./notifications-card";

/** Secret ICS URL for Outlook / iPhone Calendar. Shown once; rotate or turn off any time. */
export function CalendarFeedCard() {
  const qc = useQueryClient();
  const { data } = useNotificationSettings();
  const [link, setLink] = useState<{ url: string; webcal: string } | null>(null);
  const enabled = data?.calendarFeed.enabled;

  async function create() {
    if (enabled && !confirm("Create a new link? The current one stops working in every calendar that uses it.")) return;
    try {
      setLink(await api<{ url: string; webcal: string }>("/api/calendar-feed", { method: "POST" }));
      await qc.invalidateQueries({ queryKey: notifKey });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function turnOff() {
    if (!confirm("Turn off the calendar feed? Calendars subscribed to it stop updating.")) return;
    try {
      await api("/api/calendar-feed", { method: "DELETE" });
      setLink(null);
      await qc.invalidateQueries({ queryKey: notifKey });
      toast.success("Calendar feed turned off");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Card data-testid="calendar-feed-card">
      <CardHeader>
        <CardTitle>Calendar feed</CardTitle>
        <CardDescription>
          See every due date in Outlook or iPhone Calendar, with alarms before each one. Works without the app open. Anyone with the link can see titles and dates, so
          keep it private.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {enabled && !link && <p>The feed is on (link created {formatIsoDate((data?.calendarFeed.createdAt ?? "").slice(0, 10))}). For security the link isn&apos;t shown again; create a new one if you need it.</p>}
        {link && (
          <div className="space-y-2" data-testid="calendar-link">
            <p className="font-medium">Your private calendar link (shown once)</p>
            <div className="flex gap-2">
              <Input readOnly value={link.url} aria-label="Calendar link" className="h-11 font-mono text-xs md:h-9" onFocus={(e) => e.currentTarget.select()} />
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(link.url).then(cancelClipboardClear, () => undefined);
                  toast.success("Link copied");
                }}
                aria-label="Copy link"
              >
                <Copy />
              </Button>
            </div>
            <Button asChild variant="outline">
              <a href={link.webcal}>
                <CalendarPlus />
                Add to iPhone / Mac Calendar
              </a>
            </Button>
            <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-xs">
              <li>iPhone: tap the button above, or Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar, and paste the link.</li>
              <li>Outlook (Windows or web): Add calendar → Subscribe from web → paste the link.</li>
              <li>Calendars refresh on their own schedule (Outlook can take a few hours).</li>
            </ul>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant={enabled ? "outline" : "default"} onClick={create}>
            {enabled ? <RefreshCw /> : <CalendarPlus />}
            {enabled ? "Create a new link" : "Create calendar link"}
          </Button>
          {enabled && (
            <Button variant="ghost" className="text-destructive" onClick={turnOff}>
              <XCircle />
              Turn off
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
