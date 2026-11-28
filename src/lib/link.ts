/**
 * Saved links (shared by the browser and the server).
 * Only http(s) is allowed, so a saved "link" can never run script (javascript:, data:, vbscript:)
 * or open a local file. Addresses with a user:password part are refused (a common phishing trick).
 */
export const MAX_URL_LENGTH = 2000;

/** Returns the cleaned URL, or null when it isn't an acceptable web link. "example.com/x" gets https://. */
export function normaliseLink(input: string): string | null {
  const raw = input.trim();
  if (!raw || raw.length > MAX_URL_LENGTH || /\s/.test(raw)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  // Bare "www.x.com/..." or "x.com" -> https; anything else with a scheme must be http(s).
  const candidate = hasScheme ? raw : /^[\w-]+(\.[\w-]+)+([/?#:].*)?$/.test(raw) ? `https://${raw}` : null;
  if (!candidate) return null;
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || !u.hostname) return null;
  return u.toString();
}

/** "docs.google.com" for display. */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
