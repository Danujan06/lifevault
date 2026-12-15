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
  | "lock_settings"
  | "mcp_key_hash"
  | "mcp_key_created_at"
  | "mcp_last_used_at"
  | "mcp_categories"
  | "mcp_activity";

export async function getSetting(key: SettingKey): Promise<string | null> {
  const store = await getStore();
  const rows = await store.list("settings");
  return rows.find((r) => r.key === key)?.value ?? null;
}

export async function setSetting(key: SettingKey, value: string): Promise<void> {
  const store = await getStore();
  const rows = await store.list("settings");
  const existing = rows.find((r) => r.key === key);
  if (existing) await store.update("settings", existing.id, { value });
  else await store.insert("settings", [{ key, value }]);
}
