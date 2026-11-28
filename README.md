# LifeVault

A private life-admin app for one person: documents and key numbers, payments and renewals, purchases and warranties, with reminders. It runs on **Windows (Chrome/Edge)** and **iPhone (Safari / Home Screen app)**.

- **Stack:** Next.js 16 (TypeScript) on Vercel · Google Sheets as the database · Google Drive for files · Google sign-in (one allowed account) + PIN quick-lock.
- **Design:** [docs/DESIGN.md](docs/DESIGN.md) (architecture, data model, reminder engine, security, phases).
- **Status:** Phases 1–5 complete (foundation, Vault, Payments and the reminder timeline, Purchases/warranties and Memos, notifications, calendar feed and search). Hardening and export come in Phase 6.

## Run it locally (no Google account needed)

Requirements: Node.js 22+ (24 recommended).

```
npm install
npm run keys:gen -- --dev
npm run dev
```

Open <http://localhost:3000> → **Dev sign-in (local only)** → set a PIN.

This uses the **in-memory store** (data disappears when the server stops) and a **dev sign-in button** that exists only on your PC: both are refused on Vercel.

## Run it against Google Sheets

Follow [docs/SETUP-GOOGLE.md](docs/SETUP-GOOGLE.md), then set `LV_STORE=sheets` in `.env.local`.

## Deploy

[docs/DEPLOY.md](docs/DEPLOY.md) (GitHub Actions runs every check, then deploys to Vercel: `main` → production, pull requests → preview) and [docs/IPHONE.md](docs/IPHONE.md) (installing on the iPhone).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 3000 |
| `npm run check` | Lint + typecheck + unit tests |
| `npm test` | Unit tests (Vitest) |
| `npm run e2e` | End-to-end tests (Playwright): builds the app and runs every test on desktop Chromium **and** iPhone WebKit. First time: `npm run e2e:install` |
| `npm run keys:gen` | Print new secrets (`-- --dev` writes a local `.env.local`) |
| `npm run google:auth` | Get the Google refresh token for data access |
| `npm run setup:sheets` | Create the spreadsheet + Drive folders, or re-apply the schema |
| `npm run icons` | Regenerate app icons |

## Project layout

```
src/app/            pages (route groups: (public) sign-in/offline, (gate) lock/PIN setup, (app) the app) and /api routes
src/proxy.ts        request gate: session + PIN lock, CSRF origin check, security headers (CSP nonce)
src/server/         server-only modules: auth, crypto, store (Sheets/memory), google, audit, settings
src/components/     UI: shell (sidebar, bottom nav, idle lock, install hint), shadcn/ui
public/sw.js        service worker (app shell only, never caches /api)
scripts/            setup scripts (keys, Google auth, spreadsheet)
tests/  e2e/        Vitest unit tests, Playwright end-to-end tests
docs/               design and how-to guides
```

## Security in one paragraph

Only `LV_ALLOWED_EMAIL` can sign in (Google handles passwords and 2FA). Sessions are signed HttpOnly cookies; a separate short-lived "unlock" cookie enforces the PIN lock on the server, and every data API returns `423 Locked` without it. Five wrong PINs revoke every session. Secret values are encrypted with AES-256-GCM before they reach the spreadsheet; the key lives only in environment variables. Files are encrypted too unless you choose "Readable in Google Drive" when uploading. Nothing from `/api` is ever cached on the device. See [docs/security-checklist.md](docs/security-checklist.md).

**Back up `LV_MASTER_KEYS` in a password manager. Without it, encrypted data can't be recovered.**
