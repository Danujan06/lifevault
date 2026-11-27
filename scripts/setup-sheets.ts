/**
 * One-time: creates the "LifeVault" Drive folder (with Files and Backups subfolders) and the
 * "LifeVault DB" spreadsheet inside it, then writes all tab headers.
 *
 *   npm run setup:sheets
 *
 * Needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN in .env.local.
 * If LV_SPREADSHEET_ID is already set, it only (re)applies the schema to that spreadsheet.
 */
import { OAuth2Client } from "google-auth-library";
import { sheets as sheetsApi } from "@googleapis/sheets";
import { drive as driveApi } from "@googleapis/drive";
import { GoogleSheetsApi } from "../src/server/google/google-sheets-api";
import { SheetsStore } from "../src/server/store/sheets-store";
import { loadEnvLocal, setEnvVars } from "./lib/env-file";

loadEnvLocal();

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, LV_SPREADSHEET_ID } = process.env;
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
  console.error("Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN in .env.local first.");
  process.exit(1);
}

const auth = new OAuth2Client({ clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET });
auth.setCredentials({ refresh_token: GOOGLE_REFRESH_TOKEN });
const sheets = sheetsApi({ version: "v4", auth });
const drive = driveApi({ version: "v3", auth });

async function folder(name: string, parent?: string): Promise<string> {
  const res = await drive.files.create({
    requestBody: { name, mimeType: "application/vnd.google-apps.folder", parents: parent ? [parent] : undefined },
    fields: "id",
  });
  return res.data.id!;
}

let spreadsheetId = LV_SPREADSHEET_ID;
let rootFolder: string | undefined;

if (!spreadsheetId) {
  rootFolder = await folder("LifeVault");
  const filesFolder = await folder("Files", rootFolder);
  const backupsFolder = await folder("Backups", rootFolder);
  const created = await drive.files.create({
    requestBody: { name: "LifeVault DB", mimeType: "application/vnd.google-apps.spreadsheet", parents: [rootFolder] },
    fields: "id",
  });
  spreadsheetId = created.data.id!;
  // New spreadsheets start with a "Sheet1" tab; keep it until our tabs exist, then remove it.
  console.log(`Created folder LifeVault (Files: ${filesFolder}, Backups: ${backupsFolder})`);
}

const store = new SheetsStore(new GoogleSheetsApi(sheets, spreadsheetId));
await store.ensureSchema();

const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets.properties(sheetId,title)" });
const stray = (meta.data.sheets ?? []).find((s) => s.properties?.title === "Sheet1");
if (stray?.properties?.sheetId !== undefined) {
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ deleteSheet: { sheetId: stray.properties.sheetId } }] },
  });
}

setEnvVars({ LV_SPREADSHEET_ID: spreadsheetId, ...(rootFolder ? { LV_DRIVE_FOLDER_ID: rootFolder } : {}) });
console.log(`\nSchema applied. Saved LV_SPREADSHEET_ID${rootFolder ? " and LV_DRIVE_FOLDER_ID" : ""} to .env.local.`);
console.log(`\nOpen it: https://docs.google.com/spreadsheets/d/${spreadsheetId}`);
