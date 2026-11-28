import "server-only";
import type { drive_v3 } from "@googleapis/drive";
import { withRetry } from "./retry";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const PREFIX = "LifeVault DB backup";
export const KEEP_BACKUPS = 8;

/**
 * Weekly backup: copies the spreadsheet into "LifeVault/Backups" and keeps the newest 8.
 * Encrypted cells stay encrypted in the copies. Old copies go to the Drive trash.
 * drive.file lets the app copy and see only files it created.
 */
export async function backupSpreadsheet(drive: drive_v3.Drive, spreadsheetId: string, rootFolderId: string, date: string) {
  const q = `'${rootFolderId}' in parents and name = 'Backups' and mimeType = '${FOLDER_MIME}' and trashed = false`;
  const found = await withRetry(() => drive.files.list({ q, fields: "files(id)", pageSize: 1, spaces: "drive" }));
  const folderId =
    found.data.files?.[0]?.id ??
    (await withRetry(() => drive.files.create({ requestBody: { name: "Backups", mimeType: FOLDER_MIME, parents: [rootFolderId] }, fields: "id" }))).data.id!;

  const copy = await withRetry(() =>
    drive.files.copy({ fileId: spreadsheetId, requestBody: { name: `${PREFIX} ${date}`, parents: [folderId] }, fields: "id" }),
  );

  const all = await withRetry(() =>
    drive.files.list({ q: `'${folderId}' in parents and trashed = false and name contains '${PREFIX}'`, fields: "files(id,name)", pageSize: 100, spaces: "drive" }),
  );
  const old = (all.data.files ?? []).sort((a, b) => (b.name ?? "").localeCompare(a.name ?? "")).slice(KEEP_BACKUPS);
  for (const f of old) if (f.id) await withRetry(() => drive.files.update({ fileId: f.id!, requestBody: { trashed: true } }));
  return { id: copy.data.id ?? "", trashed: old.length };
}
