// Loads LifeVault's settings into the linked Vercel project (Production + Preview).
//
//   npm run vercel:env
//
// - Secrets (session secret, cron secret, master encryption key) are generated here and sent
//   straight to Vercel as Sensitive values; they are never written to disk.
// - Variables that already exist in Vercel are left untouched, so running this again is safe
//   and will NEVER replace your master key. Run it again after the Google setup to add those values.
// - Requires `npx vercel@67 login` and `npx vercel@67 link` first.
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";

const ENVS = "production,preview";

// Values you set up locally (Google ids/tokens, allowed email) are taken from .env.local
// so they never have to be typed or shown. Generated secrets are never read from it.
const FROM_LOCAL = new Set(["LV_ALLOWED_EMAIL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "LV_SPREADSHEET_ID", "LV_DRIVE_FOLDER_ID"]);
const local = {};
try {
  const { parseEnv } = await import("node:util");
  const { readFileSync } = await import("node:fs");
  Object.assign(local, parseEnv(readFileSync(".env.local", "utf8")));
} catch {
  /* no .env.local */
}

function vercel(args, input) {
  // On Windows npx is a .cmd file and needs a shell. Pass one command string (args are fixed
  // names and flags, never user input; values always go through stdin).
  const res =
    process.platform === "win32"
      ? spawnSync(`npx --yes vercel@67 ${args.join(" ")}`, { input, encoding: "utf8", shell: true })
      : spawnSync("npx", ["--yes", "vercel@67", ...args], { input, encoding: "utf8" });
  return { ok: res.status === 0, out: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

const listed = vercel(["env", "ls", "--environment", "production"]);
if (!listed.ok) {
  console.error("Couldn't list Vercel variables. Run `npx vercel@67 login` and `npx vercel@67 link` first.\n");
  console.error(listed.out.split("\n").slice(-5).join("\n"));
  process.exit(1);
}
const exists = (name) => new RegExp(`(^|\\s)${name}(\\s|$)`, "m").test(listed.out);

function add(name, value, sensitive) {
  if (exists(name)) {
    console.log(`  = ${name} already set, kept`);
    return;
  }
  const args = ["env", "add", name, "--environment", ENVS, "--yes", sensitive ? "--sensitive" : "--no-sensitive"];
  const r = vercel(args, value);
  console.log(r.ok ? `  + ${name}` : `  ! ${name} failed: ${r.out.trim().split("\n").pop()}`);
}

console.log("\nPlain settings");
add("LV_STORE", "sheets", false);
add("LV_TIMEZONE", "Asia/Colombo", false);
add("LV_CURRENCY", "LKR", false);
add("LV_PIN_IDLE_MINUTES", "5", false);

console.log("\nGenerated secrets");
add("LV_SESSION_SECRET", randomBytes(48).toString("base64url"), true);
add("CRON_SECRET", randomBytes(32).toString("base64url"), true);

// Web Push (Phase 5). The public key is not secret; the private one is.
if (exists("VAPID_PUBLIC_KEY") || exists("VAPID_PRIVATE_KEY")) {
  console.log("  = VAPID keys already set, kept");
} else {
  const webpush = await import("web-push");
  const vapid = webpush.generateVAPIDKeys();
  add("VAPID_PUBLIC_KEY", vapid.publicKey, false);
  add("VAPID_PRIVATE_KEY", vapid.privateKey, true);
}

let newMasterKey = null;
if (exists("LV_MASTER_KEYS")) {
  console.log("  = LV_MASTER_KEYS already set, kept (never replaced by this script)");
} else {
  const now = new Date();
  const keyId = `k${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  newMasterKey = `${keyId}:${randomBytes(32).toString("base64")}`;
  add("LV_MASTER_KEYS", newMasterKey, true);
  add("LV_ACTIVE_KEY_ID", keyId, false);
}

console.log("\nYour values (press Enter to skip any you don't have yet; run this script again later)");
const rl = createInterface({ input: process.stdin, output: process.stdout });
const asks = [
  ["LV_ALLOWED_EMAIL", "Gmail address allowed to sign in", false],
  ["GOOGLE_CLIENT_ID", "Google OAuth client ID", false],
  ["GOOGLE_CLIENT_SECRET", "Google OAuth client secret", true],
  ["GOOGLE_REFRESH_TOKEN", "Google refresh token (npm run google:auth)", true],
  ["LV_SPREADSHEET_ID", "Spreadsheet ID (npm run setup:sheets)", false],
  ["LV_DRIVE_FOLDER_ID", "Drive folder ID (npm run setup:sheets)", false],
];
for (const [name, label, sensitive] of asks) {
  if (exists(name)) {
    console.log(`  = ${name} already set, kept`);
    continue;
  }
  if (FROM_LOCAL.has(name) && local[name]) {
    add(name, local[name], sensitive);
    continue;
  }
  const value = (await rl.question(`  ${label}: `)).trim();
  if (value) add(name, value, sensitive);
}
rl.close();

if (newMasterKey) {
  console.log("\n================================================================");
  console.log(" SAVE THIS IN YOUR PASSWORD MANAGER NOW (shown only once):");
  console.log(`   LV_MASTER_KEYS=${newMasterKey}`);
  console.log(" Without it, encrypted values and files can never be recovered.");
  console.log(" Then clear this terminal (type: cls).");
  console.log("================================================================");
}
console.log("\nDone. Variables apply to the next deployment.");
