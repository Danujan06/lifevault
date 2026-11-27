import { randomBytes } from "node:crypto";
import { decryptBytes, encryptBytes, type Keyring } from "./aead";

/**
 * Envelope encryption for attachments: each file gets its own random 256-bit key.
 * The file key is stored encrypted with the master keyring (attachments.file_key), so rotating
 * the master key only re-encrypts small keys, never the files themselves.
 *
 * Stored blob format: version(1)=0x01 | nonce(12) | ciphertext | tag(16)
 */
const VERSION = 0x01;
const FILE_KEY_ID = "file";

function fileRing(key: Buffer): Keyring {
  return { activeId: FILE_KEY_ID, keys: new Map([[FILE_KEY_ID, key]]) };
}

export function newFileKey(): Buffer {
  return randomBytes(32);
}

export function encryptFile(plain: Buffer, fileKey: Buffer, aad: string): Buffer {
  const { payload } = encryptBytes(plain, aad, fileRing(fileKey));
  return Buffer.concat([Buffer.from([VERSION]), payload]);
}

export function decryptFile(blob: Buffer, fileKey: Buffer, aad: string): Buffer {
  if (blob.length < 1 || blob[0] !== VERSION) throw new Error("Unknown file format");
  return decryptBytes(blob.subarray(1), FILE_KEY_ID, aad, fileRing(fileKey));
}
