import { sendNotification } from "web-push";

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export type SendResult = { ok: true } | { ok: false; gone: boolean };

export interface PushSender {
  readonly kind: "web-push" | "dry-run" | "none";
  send(target: PushTarget, payload: PushPayload): Promise<SendResult>;
}

/**
 * Only the browsers' own push services are accepted as subscription endpoints, so a stored
 * endpoint can never make the server call an arbitrary URL (SSRF).
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.services\.mozilla\.com$/];

export function isPushEndpoint(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}

export class WebPushSender implements PushSender {
  readonly kind = "web-push" as const;
  constructor(private vapid: { subject: string; publicKey: string; privateKey: string }) {}

  async send(target: PushTarget, payload: PushPayload): Promise<SendResult> {
    if (!isPushEndpoint(target.endpoint)) return { ok: false, gone: true };
    try {
      await sendNotification({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, JSON.stringify(payload), {
        vapidDetails: this.vapid,
        TTL: 12 * 60 * 60, // a digest older than 12 hours isn't worth showing
        // "high": deliver now. With "normal", iPhone held the 08:56 digest until the phone woke for
        // something else (lower urgency may be batched in power saving). One push a day, so
        // high priority costs nothing in battery.
        urgency: "high",
        timeout: 10_000,
      });
      return { ok: true };
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      return { ok: false, gone: status === 404 || status === 410 };
    }
  }
}

/** Local dev / e2e: remembers what would have been sent. */
export class DryRunSender implements PushSender {
  readonly kind = "dry-run" as const;
  constructor(public sent: { endpoint: string; payload: PushPayload }[]) {}
  async send(target: PushTarget, payload: PushPayload): Promise<SendResult> {
    if (target.endpoint.includes("gone")) return { ok: false, gone: true };
    this.sent.push({ endpoint: target.endpoint, payload });
    return { ok: true };
  }
}

export class NoSender implements PushSender {
  readonly kind = "none" as const;
  async send(): Promise<SendResult> {
    return { ok: false, gone: false };
  }
}
