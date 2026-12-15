import { createHash } from "node:crypto";
import { materialise } from "@/server/reminders/materialise";
import type { Store, StoredRow } from "@/server/store/types";
import { digestMessage, selectDigest, type DigestItem } from "./digest";
import { isPushEndpoint, type PushPayload, type PushSender } from "./push";

const SUBS = "push_subscriptions";
const LOG = "notification_log";
/** A subscription that fails this many times in a row (not 404/410) is dropped. */
export const MAX_FAILURES = 5;

export interface DeviceDTO {
  id: string;
  label: string;
  lastSuccessAt: string;
  createdAt: string;
  /** Push service host only (e.g. "web.push.apple.com"), never the full endpoint. */
  service: string;
  /** Short SHA-256 of the endpoint, so a browser can recognise its own row without the endpoint leaving the server. */
  fingerprint: string;
}

/** Same algorithm as the browser side (features/notifications/push-sync.ts). */
export function endpointFingerprint(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 16);
}

function hostOf(endpoint: string): string {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return "";
  }
}

export interface DailyResult {
  /** FAILED: there were items and devices, but no device accepted the push. */
  status: "SENT" | "FAILED" | "NOTHING_DUE" | "ALREADY_RAN" | "NO_DEVICES" | "PUSH_OFF";
  itemCount: number;
  sent: number;
  failed: number;
  removed: number;
}

export interface NotificationsDeps {
  store: Store;
  sender: PushSender;
  today: string;
  minimal: boolean;
}

export function createNotificationsService({ store, sender, today, minimal }: NotificationsDeps) {
  function toDevice(r: StoredRow): DeviceDTO {
    return {
      id: r.id,
      label: r.device_label,
      lastSuccessAt: r.last_success_at,
      createdAt: r.created_at,
      service: hostOf(r.endpoint),
      fingerprint: endpointFingerprint(r.endpoint),
    };
  }

  /** Sends one payload to every device; prunes dead subscriptions. */
  async function broadcast(payload: PushPayload) {
    const subs = await store.list(SUBS);
    let sent = 0;
    let failed = 0;
    let removed = 0;
    for (const s of subs) {
      const res = await sender.send({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, payload);
      if (res.ok) {
        sent++;
        await store.update(SUBS, s.id, { last_success_at: new Date().toISOString(), failure_count: "0" });
        continue;
      }
      failed++;
      const failures = (Number(s.failure_count) || 0) + 1;
      if (res.gone || failures >= MAX_FAILURES) {
        await store.softDelete(SUBS, s.id);
        removed++;
      } else {
        await store.update(SUBS, s.id, { failure_count: String(failures) });
      }
    }
    return { devices: subs.length, sent, failed, removed };
  }

  async function lastDigestDay(): Promise<string | null> {
    const days = (await store.list(LOG))
      .filter((l) => l.channel === "push" && l.dedupe_key.endsWith(":digest") && l.dedupe_key < `${today}:digest`)
      .map((l) => l.dedupe_key.slice(0, 10))
      .sort();
    return days.at(-1) ?? null;
  }

  async function digestItems(): Promise<DigestItem[]> {
    const t = await store.batchList(["due_items", "obligations", "vault_records", "tasks"]);
    return selectDigest(
      t.due_items,
      { obligations: new Map(t.obligations.map((o) => [o.id, o])), vault: new Map(t.vault_records.map((r) => [r.id, r])), tasks: new Map(t.tasks.map((k) => [k.id, k])) },
      today,
      await lastDigestDay(),
    );
  }

  return {
    async listDevices(): Promise<DeviceDTO[]> {
      return (await store.list(SUBS)).map(toDevice).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    /**
     * Saves (or refreshes) this browser's subscription. Same endpoint = same device.
     * A NEW endpoint with the same device label on the same push service replaces the old row:
     * on iPhone, removing and re-adding the Home Screen app creates a new subscription, and
     * Apple keeps accepting (but never showing) pushes for the old one, so it would otherwise
     * look "sent" forever. One user, so two devices with an identical label is unlikely; if it
     * happens, the other device re-registers itself the next time it opens the app.
     */
    async subscribe(input: { endpoint: string; p256dh: string; auth: string; label: string }): Promise<DeviceDTO & { replaced: number }> {
      if (!isPushEndpoint(input.endpoint)) throw new Error("Not a browser push service");
      const subs = await store.list(SUBS);
      const existing = subs.find((s) => s.endpoint === input.endpoint);
      const row = { endpoint: input.endpoint, p256dh: input.p256dh, auth: input.auth, device_label: input.label, failure_count: "0" };
      if (existing) return { ...toDevice(await store.update(SUBS, existing.id, row)), replaced: 0 };
      const host = hostOf(input.endpoint);
      const stale = subs.filter((s) => s.device_label === input.label && hostOf(s.endpoint) === host);
      for (const s of stale) await store.softDelete(SUBS, s.id);
      const [created] = await store.insert(SUBS, [{ ...row, last_success_at: "" }]);
      return { ...toDevice(created), replaced: stale.length };
    },

    async unsubscribe(by: { endpoint?: string; id?: string }): Promise<boolean> {
      const match = (await store.list(SUBS)).find((s) => (by.id ? s.id === by.id : s.endpoint === by.endpoint));
      if (!match) return false;
      await store.softDelete(SUBS, match.id);
      return true;
    },

    async sendTest() {
      return broadcast({ title: "LifeVault", body: "Test notification: notifications are working on this device.", url: "/settings", tag: "lv-test" });
    },

    /** What today's digest contains (for the settings preview and the cron). */
    digestItems,

    /**
     * The daily job: top up the timeline, pick today's items, send one digest per day.
     * The dedupe row is written BEFORE sending, so a retried or doubled cron call never
     * sends twice (at worst a crash mid-send loses that day's push).
     */
    async runDaily(): Promise<DailyResult> {
      await materialise(store, today);
      const key = `${today}:digest`;
      const none = { itemCount: 0, sent: 0, failed: 0, removed: 0 };
      if ((await store.list(LOG)).some((l) => l.dedupe_key === key && l.channel === "push")) return { status: "ALREADY_RAN", ...none };
      if (sender.kind === "none") return { status: "PUSH_OFF", ...none };

      const items = await digestItems();
      const devices = await store.list(SUBS);
      const status = !items.length ? "NOTHING_DUE" : !devices.length ? "NO_DEVICES" : "SENDING";
      const [log] = await store.insert(LOG, [{ dedupe_key: key, channel: "push", sent_at: "", item_count: String(items.length), status }]);
      if (status !== "SENDING") return { status, ...none, itemCount: items.length };

      const r = await broadcast(digestMessage(items, today, minimal));
      await store.update(LOG, log.id, { status: r.sent ? "SENT" : "FAILED", sent_at: new Date().toISOString() });
      return { status: r.sent ? "SENT" : "FAILED", itemCount: items.length, sent: r.sent, failed: r.failed, removed: r.removed };
    },

    /**
     * Records that a once-a-day job (e.g. the weekly backup) is running; false if it already ran
     * or is running. A claim marked failed (failClaim) doesn't count, so the job can try again.
     */
    async claimOnce(key: string, channel: string): Promise<boolean> {
      if ((await store.list(LOG)).some((l) => l.dedupe_key === key && l.channel === channel && l.status !== "FAILED")) return false;
      await store.insert(LOG, [{ dedupe_key: key, channel, sent_at: new Date().toISOString(), item_count: "0", status: "SENT" }]);
      return true;
    },

    /** Marks a claimed job as failed, so a later run (the same day or the next) tries again. */
    async failClaim(key: string, channel: string): Promise<void> {
      for (const l of (await store.list(LOG)).filter((x) => x.dedupe_key === key && x.channel === channel && x.status !== "FAILED")) {
        await store.update(LOG, l.id, { status: "FAILED" });
      }
    },

    /** The date (YYYY-MM-DD) of the last successful run of a "<date>:<job>" claim, or null. */
    async lastSuccess(channel: string): Promise<string | null> {
      const dates = (await store.list(LOG))
        .filter((l) => l.channel === channel && l.status === "SENT")
        .map((l) => l.dedupe_key.split(":")[0])
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
      return dates.at(-1) ?? null;
    },
  };
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
