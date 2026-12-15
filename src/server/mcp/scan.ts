import { luhnValid } from "@/lib/card-guard";

/**
 * Last-resort net on everything the connector sends to Claude, after the field allow-list and
 * the category switches. Masks anything that looks like a secret, even inside text the user
 * typed in a plain field:
 * - LifeVault ciphertext ("enc:v1:…")
 * - well-known key formats (OpenAI/Anthropic sk-, Stripe, GitHub, AWS, Slack, Google, lv_mcp_)
 * - a value after a secret word: "PIN 4471", "password: hunter2", "OTP=123456", "api key is …"
 * - card numbers (13–19 digits passing Luhn) → last 4 only
 * - long random-looking tokens: 24+ characters mixing upper, lower and digits
 *
 * It can't recognise a short password typed on its own ("hunter2"): that's what secure fields
 * and the category switches are for.
 */
const KNOWN_KEYS =
  /\b(?:sk-(?:ant-)?[A-Za-z0-9_-]{16,}|[sr]k_(?:live|test)_[A-Za-z0-9]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abposr]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,}|lv_mcp_[A-Za-z0-9_-]{20,})/g;

const SECRET_WORD = String.raw`(?:password|passwd|pwd|pass ?code|passphrase|pin(?: ?code| ?no\.?| ?number)?|otp|cvv2?|cvc2?|secret|api[ _-]?key|access ?key|token)`;
/** "password: x", "pin = x", "api key is x": any value after an explicit separator. */
const WORD_THEN_SEPARATOR = new RegExp(String.raw`\b(${SECRET_WORD})(\s*(?:[:=]|\bis\b)\s*)([^\s",;]+)`, "gi");
/** "PIN 4471", "OTP 123456": a value with a digit straight after the word. */
const WORD_THEN_DIGITS = new RegExp(String.raw`\b(${SECRET_WORD})(\s+)((?=[^\s",;]*\d)[^\s",;]{3,})`, "gi");

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export function scanOutgoing(text: string): { text: string; redactions: number } {
  let redactions = 0;
  const mask = (replacement: string) => {
    redactions++;
    return replacement;
  };

  let out = text.replace(/enc:v\d+:[A-Za-z0-9:+/=_-]+/g, () => mask("[hidden]"));
  out = out.replace(KNOWN_KEYS, () => mask("[hidden]"));
  out = out.replace(WORD_THEN_SEPARATOR, (m, word: string, sep: string, value: string) =>
    value === "[hidden]" ? m : mask(`${word}${sep}[hidden]`),
  );
  out = out.replace(WORD_THEN_DIGITS, (m, word: string, sep: string, value: string) =>
    value === "[hidden]" ? m : mask(`${word}${sep}[hidden]`),
  );

  // IDs (UUIDs) are not cards: a run like "0400-4261-8254-1" inside one can pass Luhn by chance.
  const ids = [...out.matchAll(UUID)].map((u) => [u.index, u.index + u[0].length] as const);
  const inId = (at: number, len: number) => ids.some(([s, e]) => at < e && at + len > s);
  out = out.replace(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, (m, at: number) => {
    if (inId(at, m.length)) return m;
    const digits = m.replace(/[ -]/g, "");
    if (digits.length < 13 || digits.length > 19 || !luhnValid(digits) || /^(\d)\1+$/.test(digits)) return m;
    return mask(`•••• ${digits.slice(-4)}`);
  });

  out = out.replace(/[A-Za-z0-9+/_-]{24,}/g, (m) =>
    /[a-z]/.test(m) && /[A-Z]/.test(m) && /\d/.test(m) ? mask("[hidden]") : m,
  );

  return { text: out, redactions };
}

/**
 * Scans every string in a tool result (keys stay as they are), returning a masked copy.
 * Used instead of scanning serialized JSON, where a mask could swallow an escape character.
 */
export function scanDeep<T>(value: T): { value: T; redactions: number } {
  let redactions = 0;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const r = scanOutgoing(v);
      redactions += r.redactions;
      return r.text;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return { value: walk(value) as T, redactions };
}
