"use client";

export const CLIPBOARD_CLEAR_MS = 60_000;
let clearTimer: number | undefined;

/**
 * Copies a secret that has to be fetched from the server first.
 *
 * Safari only allows clipboard writes inside the tap that triggered them, and an `await fetch`
 * ends that window. Passing a *promise* to ClipboardItem keeps the write attached to the tap,
 * which is the only way this works on iPhone. Other browsers fall back to writeText.
 *
 * Returns true if a clear was scheduled (best effort: only works while the page has focus;
 * iOS never lets a page clear the clipboard later).
 */
export async function copySecret(fetchValue: () => Promise<string>): Promise<{ autoClear: boolean }> {
  let fetched: Promise<string> | null = null;
  const getValue = () => (fetched ??= fetchValue());

  let copied = false;
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      const blob = getValue().then((v) => new Blob([v], { type: "text/plain" }));
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      copied = true;
    } catch (err) {
      // If fetching failed (wrong PIN, offline...), surface that error rather than a clipboard one.
      await getValue();
      void err;
    }
  }
  if (!copied) {
    const value = await getValue();
    await navigator.clipboard.writeText(value);
  }

  window.clearTimeout(clearTimer);
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (isIos) return { autoClear: false };
  clearTimer = window.setTimeout(() => {
    if (document.hasFocus()) navigator.clipboard.writeText("").catch(() => undefined);
  }, CLIPBOARD_CLEAR_MS);
  return { autoClear: true };
}
