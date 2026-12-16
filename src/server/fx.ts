import "server-only";
import { z } from "zod";
import { CURRENCIES } from "@/lib/payment-meta";
import { addSnapshot, DEFAULT_FX_COLUMN, EMPTY_FX, isFxColumn, parseSampathTime, type FxColumn, type FxQuote, type FxSnapshot, type FxState } from "@/lib/fx";
import { getSetting, setSetting } from "@/server/settings";
import { ValidationError } from "@/server/vault/errors";

/** Sampath Bank's own feed behind sampath.lk/rates-and-charges (Exchange rates tab). */
export const SAMPATH_URL = "https://www.sampath.lk/api/exchange-rates";

/** Ask again after this long (the bank changes rates once or twice a working day). */
const FRESH_MS = 3 * 60 * 60 * 1000;
/** After a failed attempt, wait this long before trying again on a page load. */
const RETRY_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 8000;

const num = z.union([z.string(), z.number()]).transform((v) => Number(String(v).replace(/,/g, "")));
const feed = z.object({
  success: z.literal(true),
  data: z.array(
    z.object({
      CurrCode: z.string(),
      ODBUY: num,
      TTBUY: num,
      TTSEL: num,
      RateWEF: z.string().optional().default(""),
    }),
  ),
});

/** Only the currencies the app offers, so the stored history stays small. */
const WANTED = new Set<string>(CURRENCIES.filter((c) => c !== "LKR"));
const ok = (n: number) => Number.isFinite(n) && n > 0 && n < 1_000_000;

/** Reads Sampath's feed into a snapshot. Throws with a short reason when it can't. */
export async function fetchSampath(today: string, fetchImpl: typeof fetch = fetch): Promise<FxSnapshot> {
  const res = await fetchImpl(SAMPATH_URL, {
    headers: { Accept: "application/json", "User-Agent": "LifeVault/1.0 (personal bill tracker)" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Sampath answered ${res.status}`);
  // Sometimes the site answers with a browser check instead of the rates. We don't try to get
  // past it: the last rates known stay in use, and Settings lets you type today's rate in.
  if (!(res.headers.get("content-type") ?? "").includes("json")) throw new Error("Sampath asked for a browser check instead of giving the rates");
  const parsed = feed.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new Error("Sampath's rates came back in an unexpected shape");
  const rates: Record<string, FxQuote> = {};
  let effective = "";
  for (const r of parsed.data.data) {
    const code = r.CurrCode.trim().toUpperCase();
    if (!WANTED.has(code) || !ok(r.ODBUY) || !ok(r.TTBUY) || !ok(r.TTSEL)) continue;
    rates[code] = [r.ODBUY, r.TTBUY, r.TTSEL];
    if (code === "USD" || !effective) effective = parseSampathTime(r.RateWEF) || effective;
  }
  if (!rates.USD) throw new Error("Sampath's rates didn't include USD");
  return { date: effective ? effective.slice(0, 10) : today, effective, rates };
}

const snapshotSchema = z.object({
  date: z.string(),
  effective: z.string(),
  rates: z.record(z.string(), z.tuple([z.number(), z.number(), z.number()])),
  manual: z.boolean().optional(),
});
const stateSchema = z.object({
  history: z.array(snapshotSchema),
  checkedAt: z.string(),
  attemptedAt: z.string(),
  lastError: z.string(),
});

export async function readFx(): Promise<FxState> {
  const raw = await getSetting("fx_rates");
  if (!raw) return EMPTY_FX;
  try {
    const p = stateSchema.safeParse(JSON.parse(raw));
    return p.success ? p.data : EMPTY_FX;
  } catch {
    return EMPTY_FX;
  }
}

export async function fxColumn(): Promise<FxColumn> {
  const v = await getSetting("fx_column");
  return isFxColumn(v) ? v : DEFAULT_FX_COLUMN;
}

/** True when it's time to ask the bank again (never asked, rates old, or a failure long enough ago). */
export function fxStale(s: FxState, now = Date.now()): boolean {
  const since = (iso: string) => (iso ? now - Date.parse(iso) : Infinity);
  if (since(s.checkedAt) < FRESH_MS) return false;
  return s.lastError ? since(s.attemptedAt) >= RETRY_MS : true;
}

// One refresh at a time per server instance: a page load and the Settings card can ask together.
let inFlight: { forced: boolean; p: Promise<FxState> } | null = null;

/**
 * Asks Sampath for today's rates and saves them, unless they're still fresh (`force` asks anyway).
 * A bank failure is recorded in the state and the last rates known stay in use; only a failure
 * to read or save the setting itself rejects.
 */
export function refreshFx(today: string, opts: { force?: boolean; fetchImpl?: typeof fetch } = {}): Promise<FxState> {
  const force = Boolean(opts.force);
  if (inFlight && (inFlight.forced || !force)) return inFlight.p;
  // A forced refresh waits for a plain one already running, then asks the bank itself.
  const before = inFlight?.p.catch(() => undefined);
  const p = (async () => {
    await before;
    return runRefresh(today, force, opts.fetchImpl);
  })().finally(() => {
    if (inFlight?.p === p) inFlight = null;
  });
  inFlight = { forced: force, p };
  return p;
}

async function runRefresh(today: string, force: boolean, fetchImpl?: typeof fetch): Promise<FxState> {
    const before = await readFx();
    if (!force && !fxStale(before)) return before;
    const now = new Date().toISOString();
    let next: FxState;
    try {
      const snap = await fetchSampath(today, fetchImpl);
      next = { history: addSnapshot(before.history, snap), checkedAt: now, attemptedAt: now, lastError: "" };
    } catch (err) {
      const e = err as Error;
      const reason = e?.name === "TimeoutError" || e?.name === "AbortError" ? "Sampath didn't answer in time" : e?.message?.startsWith("Sampath") ? e.message : "Couldn't reach Sampath";
      console.error(`fx refresh failed: ${reason}`);
      next = { ...before, attemptedAt: now, lastError: reason };
    }
    await setSetting("fx_rates", JSON.stringify(next));
    return next;
}

/**
 * Rates typed in Settings (from Sampath's page), for when the app can't read the bank's feed.
 * They take effect today; other currencies keep their last known rates.
 */
export async function setManualRates(today: string, currency: string, quote: FxQuote): Promise<FxState> {
  const before = await readFx();
  const latest = before.history.at(-1);
  const snap: FxSnapshot = { date: today, effective: "", rates: { ...(latest?.rates ?? {}), [currency]: quote }, manual: true };
  if (latest && latest.date > today) throw new ValidationError(`The bank's rates already apply from ${latest.date}; refresh instead`);
  const history = addSnapshot(before.history, snap);
  const next: FxState = { ...before, history };
  await setSetting("fx_rates", JSON.stringify(next));
  return next;
}
