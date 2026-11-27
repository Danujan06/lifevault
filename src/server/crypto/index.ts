import "server-only";
import { env } from "@/server/env";
import { cellAad, decryptString, encryptString, parseKeyring, type Keyring } from "./aead";

let ring: Keyring | null = null;

export function keyring(): Keyring {
  if (!ring) {
    const e = env();
    ring = parseKeyring(e.LV_MASTER_KEYS, e.LV_ACTIVE_KEY_ID);
  }
  return ring;
}

export function encryptCell(table: string, column: string, rowId: string, plain: string): string {
  return encryptString(plain, cellAad(table, column, rowId), keyring());
}

export function decryptCell(table: string, column: string, rowId: string, token: string): string {
  return decryptString(token, cellAad(table, column, rowId), keyring());
}
