/**
 * Best-effort, in-memory limits for /api/mcp (per server instance, reset on cold start).
 * The key is 256 random bits, so this isn't about guessing it: it stops a flood of calls from
 * reaching Google Sheets, where every check and audit row costs quota the app itself needs.
 */
export const LIMITS = {
  /**
   * Calls with a valid key, per minute. Claude makes 3–4 per question (initialize, list, call).
   * Each costs a fresh settings read and a tool call up to 3 writes, so this stays well inside
   * Google's per-user Sheets quota (about 60 reads and 60 writes a minute), which the app shares.
   */
  callsPerMinute: 12,
  /** Failed calls per minute from one address before it gets 429 without any Sheets read. */
  failuresPerMinute: 10,
  /** Failed calls per minute from all addresses together (an address header can be forged off Vercel). */
  failuresPerMinuteAll: 50,
  /** Uncached settings reads for keys that don't match the cached hash (a key just created elsewhere). */
  freshChecksPerMinute: 20,
};

const WINDOW_MS = 60_000;

export class SlidingWindow {
  private hits = new Map<string, number[]>();

  /** Records a hit for `key` and says whether it is still within `max` per minute. */
  hit(key: string, max: number, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 1000) this.prune(now);
    return recent.length <= max;
  }

  /** Whether `key` is already over `max` in the last minute, without recording a hit. */
  over(key: string, max: number, now = Date.now()): boolean {
    return (this.hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS).length >= max;
  }

  private prune(now: number) {
    for (const [k, ts] of this.hits) if (ts.every((t) => now - t >= WINDOW_MS)) this.hits.delete(k);
  }
}

/** Lets an event through at most once per `everyMs` (used so failed calls can't flood the audit log). */
export class Throttle {
  private last = 0;
  constructor(private everyMs: number) {}
  ready(now = Date.now()): boolean {
    if (now - this.last < this.everyMs) return false;
    this.last = now;
    return true;
  }
}
