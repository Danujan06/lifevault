/** Lower-cased, accent-free, so "café" finds "cafe". Shared by server search and the list filters. */
export function normalise(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** True when `needle` (already normalised) is empty or appears in any of the fields. */
export function matchesText(needle: string, fields: string[]): boolean {
  return !needle || fields.some((f) => normalise(f ?? "").includes(needle));
}
