"use client";

export const CLIPBOARD_CLEAR_MS = 60_000;

/**
 * When the copied secret should be cleared (a timestamp, never the value). Kept in sessionStorage
 * because auto-lock replaces the page, which would lose a plain timer.
 */
const CLEAR_AT_KEY = "lv-clipboard-clear-at";
let clearTimer: number | undefined;

function readClearAt(): string | null {
  try {
    return sessionStorage.getItem(CLEAR_AT_KEY);
  } catch {
    return null;
  }
}

/** Forgets a pending clear, because the clipboard now holds something that isn't the secret. */
export function cancelClipboardClear() {
  window.clearTimeout(clearTimer);
  try {
    sessionStorage.removeItem(CLEAR_AT_KEY);
  } catch {
    // storage unavailable: nothing was scheduled
  }
}

/**
 * Clears the clipboard if a copied secret is past its time, or waits until it is.
 *
 * Browsers refuse clipboard writes while the page isn't focused, which is the usual case a minute
 * after copying (the user is pasting somewhere else). So the clear stays pending until a write
 * succeeds; ClipboardAutoClear calls this again when the user comes back.
 */
export async function clearClipboardIfDue() {
  const clearAt = readClearAt();
  if (!clearAt) return;
  window.clearTimeout(clearTimer);
  const wait = Number(clearAt) - Date.now();
  if (wait > 0) {
    clearTimer = window.setTimeout(clearClipboardIfDue, wait);
    return;
  }
  if (!document.hasFocus()) return;
  try {
    await navigator.clipboard.writeText("");
  } catch {
    return; // some browsers want a click or key press first: still pending
  }
  // Another secret may have been copied in the meantime; that one keeps its own time.
  if (readClearAt() === clearAt) cancelClipboardClear();
}

/** Returns false when the clear couldn't be scheduled. */
function scheduleClear(): boolean {
  try {
    sessionStorage.setItem(CLEAR_AT_KEY, String(Date.now() + CLIPBOARD_CLEAR_MS));
  } catch {
    return false;
  }
  void clearClipboardIfDue();
  return true;
}

/**
 * Copies a secret that has to be fetched from the server first.
 *
 * Safari only allows clipboard writes inside the tap that triggered them, and an `await fetch`
 * ends that window. Passing a *promise* to ClipboardItem keeps the write attached to the tap,
 * which is the only way this works on iPhone. Other browsers fall back to writeText.
 *
 * Returns true if a clear was scheduled: after a minute, or as soon as the user is back in the
 * app after that. Not on iOS, which doesn't let a page clear the clipboard by itself.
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

  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
  return { autoClear: !isIos && scheduleClear() };
}

/** What to tell the user after a copy. A web page can't remove entries from Windows' clipboard history. */
export function autoClearNote(): string {
  const note = "The clipboard clears after 60 seconds, or once you're back in LifeVault if you're elsewhere by then.";
  return /Windows/.test(navigator.userAgent) ? `${note} Windows clipboard history (Win+V), if it's on, keeps its own copy.` : note;
}
