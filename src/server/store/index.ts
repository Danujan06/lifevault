import "server-only";
import { env } from "@/server/env";
import { sheetsClient } from "@/server/google/client";
import { GoogleSheetsApi } from "@/server/google/google-sheets-api";
import { MemoryStore } from "./memory-store";
import { SheetsStore } from "./sheets-store";
import type { Store } from "./types";

export type { Store, StoredRow, RawRow } from "./types";

// Kept on globalThis so the memory store survives dev hot reloads within one process.
const g = globalThis as unknown as { __lvStore?: Store; __lvStoreReady?: Promise<void> };

/** Returns the configured store with its schema ensured. */
export async function getStore(): Promise<Store> {
  if (!g.__lvStore) {
    const e = env();
    g.__lvStore =
      e.LV_STORE === "sheets"
        ? new SheetsStore(new GoogleSheetsApi(sheetsClient(), e.LV_SPREADSHEET_ID!))
        : new MemoryStore();
  }
  g.__lvStoreReady ??= g.__lvStore.ensureSchema().catch((err) => {
    g.__lvStoreReady = undefined;
    throw err;
  });
  await g.__lvStoreReady;
  return g.__lvStore;
}

/** Dev/e2e only: wipes the memory store. */
export function resetMemoryStore(): void {
  if (g.__lvStore instanceof MemoryStore) {
    g.__lvStore.reset();
    g.__lvStoreReady = undefined;
  }
}
