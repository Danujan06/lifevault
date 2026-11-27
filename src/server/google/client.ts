import "server-only";
import { OAuth2Client } from "google-auth-library";
import { sheets as sheetsApi, type sheets_v4 } from "@googleapis/sheets";
import { drive as driveApi, type drive_v3 } from "@googleapis/drive";
import { env } from "@/server/env";

/**
 * Data access to my own Google account, using a long-lived refresh token with the
 * `drive.file` scope (only files this app created). Separate from sign-in.
 */
let oauth: OAuth2Client | null = null;

export function dataOAuthClient(): OAuth2Client {
  if (!oauth) {
    const e = env();
    oauth = new OAuth2Client({ clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET });
    oauth.setCredentials({ refresh_token: e.GOOGLE_REFRESH_TOKEN });
  }
  return oauth;
}

export function sheetsClient(): sheets_v4.Sheets {
  return sheetsApi({ version: "v4", auth: dataOAuthClient() });
}

export function driveClient(): drive_v3.Drive {
  return driveApi({ version: "v3", auth: dataOAuthClient() });
}
