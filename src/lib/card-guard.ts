/**
 * Guards against storing things LifeVault must never hold: full card numbers, CVVs, OTPs.
 * Shared by the browser (instant warning) and the server (enforcement).
 */

/** Luhn checksum over a digit string. */
export function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * Finds runs of 13–19 digits (spaces or dashes allowed between digits) that pass the Luhn check,
 * i.e. look like payment card numbers. Returns them masked (last 4 only) for messages.
 */
export function findCardNumbers(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  const re = /(?<![\d])(?:\d[ -]?){12,18}\d(?![\d])/g;
  for (const m of text.matchAll(re)) {
    const digits = m[0].replace(/[ -]/g, "");
    if (digits.length >= 13 && digits.length <= 19 && luhnValid(digits) && !/^(\d)\1+$/.test(digits)) {
      found.push(`•••• ${digits.slice(-4)}`);
    }
  }
  return found;
}

/** Labels that must never be stored at all. */
export function forbiddenLabel(label: string): boolean {
  return /\b(cvv2?|cvc2?|cid|otp|one[- ]?time (?:password|code))\b/i.test(label);
}

/** Labels that are usually a mistake (PINs, passwords): allowed only after confirmation. */
export function riskyLabel(label: string): boolean {
  return /\b(pin|password|passcode|passwd|security code)\b/i.test(label);
}
