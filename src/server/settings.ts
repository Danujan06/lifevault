import "server-only";
import { getStore } from "@/server/store";

/** Key/value settings stored in the `settings` tab. */
export type SettingKey =
  | "pin_hash"
  | "pin_failed_count"
  | "session_epoch"
  | "theme"
  | "materialised_on"
  | "minimal_notifications"
  | "ics_token_hash"
  | "ics_created_at"
  | "passkeys"
  | "lock_settings";

/** `fresh` skips the 30-second read cache: for checks that must see a change at once (revoking a key). */
export async function getSetting(key: SettingKey, opts: { fresh?: boolean } = {}): Promise<string | null> {
  const store = await getStore();
  const rows = await store.list("settings", { fresh: opts.fresh });
  return rows.find((r) => r.key === key)?.value ?? null;
}

export async function setSetting(key: SettingKey, value: string): Promise<void> {
  const store = await getStore();
  const rows = await store.list("settings");
  const existing = rows.find((r) => r.key === key);
  if (existing) await store.update("settings", existing.id, { value });
  else await store.insert("settings", [{ key, value }]);
}
