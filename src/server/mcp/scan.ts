import { luhnValid } from "@/lib/card-guard";

/**
 * Last-resort net on everything the connector sends to Claude, after the field allow-list.
 * Masks anything that looks like a secret, even inside text the user typed in a plain field:
 * - card numbers (13–19 digits passing Luhn) → last 4 only
 * - LifeVault ciphertext ("enc:v1:…") → never meaningful outside the app
 * - long random-looking tokens (keys, passwords): 24+ characters mixing upper, lower and digits
 * Returns the masked text and how many things were masked.
 */
export function scanOutgoing(text: string): { text: string; redactions: number } {
  let redactions = 0;
  const mask = (replacement: string) => {
    redactions++;
    return replacement;
  };

  let out = text.replace(/enc:v\d+:[A-Za-z0-9:+/=_-]+/g, () => mask("[hidden]"));

  out = out.replace(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, (m) => {
    const digits = m.replace(/[ -]/g, "");
    if (digits.length < 13 || digits.length > 19 || !luhnValid(digits) || /^(\d)\1+$/.test(digits)) return m;
    return mask(`•••• ${digits.slice(-4)}`);
  });

  out = out.replace(/[A-Za-z0-9+/_-]{24,}/g, (m) =>
    /[a-z]/.test(m) && /[A-Z]/.test(m) && /\d/.test(m) ? mask("[hidden]") : m,
  );

  return { text: out, redactions };
}
