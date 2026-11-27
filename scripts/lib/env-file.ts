import { existsSync, readFileSync, writeFileSync } from "node:fs";

/**
 * Sets variables in a dotenv file (default .env.local) without printing them.
 * Replaces an existing `NAME=` line or a commented `# NAME=` placeholder; otherwise appends.
 */
export function setEnvVars(vars: Record<string, string>, file = ".env.local"): void {
  const lines = existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : [];
  for (const [name, value] of Object.entries(vars)) {
    if (/[\r\n]/.test(value)) throw new Error(`${name} must be a single line`);
    const re = new RegExp(`^\\s*#?\\s*${name}=`);
    const idx = lines.findIndex((l) => re.test(l));
    const line = `${name}=${value}`;
    if (idx >= 0) lines[idx] = line;
    else {
      while (lines.length && lines[lines.length - 1] === "") lines.pop();
      lines.push(line, "");
    }
  }
  writeFileSync(file, lines.join("\n"));
}

export function loadEnvLocal(): void {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* no .env.local yet */
  }
}
