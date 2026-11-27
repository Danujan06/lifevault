/**
 * One-time: gets a long-lived Google refresh token for LifeVault's data access (scope drive.file:
 * only files this app creates). Run on your PC:
 *
 *   npm run google:auth
 *
 * Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local, and
 * http://localhost:8765/oauth2callback added to the OAuth client's "Authorized redirect URIs".
 * Saves GOOGLE_REFRESH_TOKEN to .env.local (never printed). `npm run vercel:env` copies it to Vercel.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { loadEnvLocal, setEnvVars } from "./lib/env-file";

loadEnvLocal();

const PORT = 8765;
const REDIRECT = `http://localhost:${PORT}/oauth2callback`;
const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local first (see docs/SETUP-GOOGLE.md).");
  process.exit(1);
}

const client = new OAuth2Client({ clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, redirectUri: REDIRECT });
const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
const state = randomBytes(16).toString("hex");
const url = client.generateAuthUrl({
  access_type: "offline",
  prompt: "consent", // forces Google to return a refresh token
  scope: ["https://www.googleapis.com/auth/drive.file"],
  state,
  code_challenge: codeChallenge,
  code_challenge_method: CodeChallengeMethod.S256,
});

const server = createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", REDIRECT);
  if (u.pathname !== "/oauth2callback") {
    res.writeHead(404).end();
    return;
  }
  if (u.searchParams.get("state") !== state || !u.searchParams.get("code")) {
    res.writeHead(400).end("State mismatch or missing code. Run the script again.");
    return;
  }
  try {
    const { tokens } = await client.getToken({ code: u.searchParams.get("code")!, codeVerifier });
    res.writeHead(200, { "Content-Type": "text/plain" }).end("Done. You can close this tab and return to the terminal.");
    if (!tokens.refresh_token) {
      console.error("\nGoogle did not return a refresh token. Remove LifeVault's access at https://myaccount.google.com/permissions and run again.");
      process.exitCode = 1;
    } else {
      setEnvVars({ GOOGLE_REFRESH_TOKEN: tokens.refresh_token });
      console.log("\nSaved GOOGLE_REFRESH_TOKEN to .env.local.");
    }
  } catch {
    res.writeHead(500).end("Token exchange failed. Check the terminal.");
    console.error("Token exchange failed. Check the client id/secret and that the redirect URI is registered.");
    process.exitCode = 1;
  } finally {
    server.close();
  }
});

server.listen(PORT, () => {
  console.log("Your browser should open Google's consent page. If it doesn't, open this URL:\n");
  console.log(url + "\n");
  if (process.platform === "win32") {
    spawn("rundll32", ["url.dll,FileProtocolHandler", url], { detached: true, stdio: "ignore" }).unref();
  }
});
