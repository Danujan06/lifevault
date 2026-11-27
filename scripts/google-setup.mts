/**
 * Asks for the values you copy from Google Cloud Console and saves them to .env.local
 * (never printed). Values already in .env.local are kept; press Enter to keep them.
 *
 *   npm run google:setup   (runs this, then google:auth, setup:sheets and vercel:env)
 */
import { createInterface } from "node:readline/promises";
import { loadEnvLocal, setEnvVars } from "./lib/env-file";

loadEnvLocal();

const rl = createInterface({ input: process.stdin, output: process.stdout });
const fields: [string, string, (v: string) => boolean][] = [
  ["LV_ALLOWED_EMAIL", "Gmail address that may sign in", (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)],
  ["GOOGLE_CLIENT_ID", "OAuth Client ID (ends in .apps.googleusercontent.com)", (v) => v.endsWith(".apps.googleusercontent.com")],
  ["GOOGLE_CLIENT_SECRET", "OAuth Client secret (starts with GOCSPX-)", (v) => v.length >= 20],
];

const updates: Record<string, string> = {};
for (const [name, label, valid] of fields) {
  const current = process.env[name];
  for (;;) {
    const answer = (await rl.question(`${label}${current ? " [Enter = keep current]" : ""}: `)).trim();
    if (!answer && current) break;
    if (answer && valid(answer)) {
      updates[name] = name === "LV_ALLOWED_EMAIL" ? answer.toLowerCase() : answer;
      break;
    }
    console.log("  That doesn't look right, try again.");
  }
}
rl.close();

if (Object.keys(updates).length) setEnvVars(updates);
console.log(`Saved to .env.local: ${Object.keys(updates).join(", ") || "nothing changed"}`);
