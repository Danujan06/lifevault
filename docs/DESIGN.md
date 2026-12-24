# LifeVault — Design (v2: single user · Next.js · Google Sheets · Vercel)

Status: **Approved** · Phases 1–5 built · Last updated: 28/11/2026

LifeVault is a personal life-admin assistant: what I need to remember (numbers, documents, purchases), where the proof is (photos, PDFs, receipts), and what I need to do and when (pay, renew, claim). The guiding rule: **the app reduces what I have to remember; it must not become another thing to maintain.**

---

## 0. Decisions

| Topic | Decision | Consequence |
|---|---|---|
| Users | **Only me** | No households, invites or roles. One allowed Google account. |
| Hosting | **Vercel (Hobby, free)** | Real HTTPS at `*.vercel.app` from day one. No VPS, no Docker, no Caddy. |
| Backend | **Next.js full-stack TypeScript** (Vercel has no official Java runtime) | One project: React UI + API route handlers + Vercel Cron. Spring Boot is dropped. |
| Database | **Google Sheets** (one private spreadsheet) | I can open and read my data by hand. All access goes through a `Store` interface so Postgres can replace it later. |
| Files | **Google Drive** (one private folder), files **encrypted** before upload | Drive shows unreadable `.bin` blobs; the app is the viewer. |
| Sign-in | **Sign in with Google, my email only** + app PIN quick-lock | No passwords stored; Google's own 2FA protects the account. |
| Platform | **Windows and iPhone, both from Phase 1** | Mobile-first responsive UI. Every phase is tested in Chrome/Edge on Windows **and** in Safari / the Home Screen app on the iPhone, using the Vercel HTTPS URL. |
| Channels | **Web Push + ICS feed** + in-app dashboard as source of truth | Telegram and email deferred behind a `NotificationChannel` interface. |
| Must-haves | **Vault, Payments/reminders, Purchases/warranties** | All three usable by the end of Phase 4. |
| Offline | **App shell only** | No data or secrets cached on the device. |
| Secret reveal | **Per-field "require PIN to reveal"** | Default: reveal/copy once past the PIN lock. All reveals logged. |

### Honest trade-offs of this stack (accepted)

1. **Sheets is not a database.** No transactions, no indexes, ~60 API requests/min per user. That's fine for one person with hundreds to a few thousand rows: the app loads whole tabs (one `batchGet` per page) and filters in memory. If it ever feels slow or limiting, the `Store` interface lets us move to free Postgres (Neon) without touching the UI or business logic.
2. **Reminders run once a day.** Vercel Hobby cron jobs can run only once per day, and the exact minute isn't guaranteed (it fires somewhere within the scheduled hour). Reminders are day-based anyway, so the app sends **one daily digest around 08:00 Sri Lanka time**. The ICS feed adds device-side alarms as a safety net.
3. **Uploads are capped at 4 MB.** Vercel functions accept at most 4.5 MB request/response bodies. Photos are compressed in the browser (usually to < 1 MB); large PDFs need shrinking first.
4. **Two places hold the keys:** Google holds the data, Vercel holds the encryption key and the Google refresh token (as encrypted environment variables). Someone who breaks into the Google account sees titles, dates and amounts, but **not** secret values or file contents, unless they also break into Vercel.
5. **Hand edits are allowed but validated.** If I edit the sheet manually and break a row (bad date, missing id), the app skips that row and lists it on a *Data issues* page instead of crashing.

### Where I'm still pushing back on the original spec

1. **Clipboard auto-clear is best-effort.** Browsers only allow it while the tab is focused, so a clear that comes due in the background runs when the user returns (Safari/Firefox: at the first click or key press), even if the app locked meanwhile. Windows clipboard history (Win+V) keeps its own copy that a web page can't remove; the copy message says so. iOS Safari blocks clipboard writes outside a tap, so on the iPhone the copied value stays on the clipboard until something else is copied. The UI won't claim it was cleared.
2. **iPhone notifications need the Home Screen app.** iOS only allows web push for a site added to the Home Screen (iOS 16.4+) with notifications allowed. In plain Safari there is no push; the ICS calendar feed covers that case.
3. **The in-app calendar stays basic.** Outlook/iPhone Calendar via ICS are better calendars.
4. **Quiet hours become one setting** (the daily digest time), since there's one notification run per day.
5. **Simpler encryption than "envelope + KMS".** For one user and a small dataset, a versioned master key with a re-encrypt script is enough (see §5.3). Envelope encryption would add moving parts without real benefit here.
6. **No TOTP inside the app.** Google sign-in already has 2FA; turn it on for the Google account (required step in setup).

---

## 1. Architecture

```mermaid
flowchart LR
  subgraph Me
    PC[Windows PC<br/>Chrome / Edge, installed PWA]
    PH[iPhone<br/>Safari, Home Screen app]
    OUT[Outlook / iPhone Calendar]
  end

  subgraph Vercel
    NEXT[Next.js app<br/>React UI + route handlers]
    MW[proxy.ts<br/>session + PIN-lock check]
    CRON[Vercel Cron<br/>daily 02:30 UTC = 08:00 LK]
    ENV[(Encrypted env vars<br/>master key, refresh token,<br/>VAPID keys)]
  end

  subgraph Google["My Google account"]
    GSI[Google sign-in]
    SHEET[(Spreadsheet<br/>LifeVault DB)]
    DRIVE[(Drive folder<br/>encrypted files)]
  end

  PUSH[Browser push services<br/>Microsoft / Google / Apple]

  PC & PH -->|HTTPS| MW --> NEXT
  OUT -->|secret ICS URL| NEXT
  PC -->|OAuth| GSI
  NEXT -->|Sheets API| SHEET
  NEXT -->|Drive API| DRIVE
  CRON --> NEXT
  NEXT -->|VAPID| PUSH --> PC & PH
  ENV -.-> NEXT
```

### Two separate Google connections

| Purpose | How | Why |
|---|---|---|
| **Who am I?** (sign-in) | Own minimal OpenID Connect flow with `google-auth-library` (authorization code + PKCE + state + nonce), scopes `openid email profile` only. Rejects any email except `LV_ALLOWED_EMAIL` (and requires `email_verified`). | Minimal scopes, nothing stored. Auth.js was dropped: v5 never shipped a stable release, and one Google account needs ~150 lines, not a framework. |
| **Read/write data** (Sheets + Drive) | A long-lived **refresh token** for my account with scope `drive.file` only, created once by `npm run google:auth` and stored in Vercel as `GOOGLE_REFRESH_TOKEN`. | Works for the daily cron when I'm not signed in. `drive.file` limits the app to the spreadsheet and folder **it created**, never the rest of my Drive. It's a non-sensitive scope, so the OAuth app can be set to *In production* without Google verification (apps left in *Testing* get refresh tokens that expire after 7 days). |

A service account was considered and rejected: on a personal Gmail account, service accounts can't own Drive files (no storage quota), so uploads would fail.

### Code modules (folders under `src/server`, enforced with ESLint import boundaries)

`auth` · `crypto` · `store` (Sheets/Memory implementations) · `google` (Sheets + Drive clients) · `files` · `vault` · `obligations` · `purchases` · `memos` · `reminders` (recurrence + materialiser + digest) · `notifications` (push, ics) · `search` · `audit`.

### Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, `proxy.ts` request gate) + TypeScript (strict) + React 19 |
| UI | Tailwind CSS, shadcn/ui, Lucide icons, TanStack Query (client cache + mutations), react-hook-form + zod |
| Dates / money | `date-fns` + `@date-fns/tz` (Asia/Colombo, DD/MM/YYYY), `Intl.NumberFormat` (LKR default) |
| Auth | `google-auth-library` (OIDC) + `jose` (signed session and unlock cookies, encrypted OAuth state cookie) |
| PIN hashing | `@node-rs/argon2` (Argon2id) |
| Google | `googleapis` (Sheets v4, Drive v3) |
| Encryption | Node `crypto` (AES-256-GCM) |
| PWA | Web App Manifest (`app/manifest.ts`) + small hand-written `public/sw.js` (shell cache, offline page; push handler in Phase 5). Serwist was dropped: it needs webpack, Next 16 builds with Turbopack. |
| Push | `web-push` (VAPID) |
| ICS | `ics` package (or a small hand-written generator) |
| Recurring rules | In-house named patterns; `rrule` package only for the custom-RRULE escape hatch |
| Tests | Vitest (unit + store contract tests), Playwright (e2e against the Memory store) |
| CI | GitHub Actions: typecheck, lint, unit tests, build, Playwright, `npm audit` |
| Deploy | Vercel Git integration: preview per branch, production on `main` |

Local development needs **only Node.js** (no Docker): `npm run dev` with `LV_STORE=memory` works with fake data and no Google setup at all.

---

## 2. Data model (spreadsheet layout)

### 2.1 Conventions

- One spreadsheet, **one tab per entity**. Row 1 = header names. The code maps columns **by header name, not position**, so reordering columns by hand doesn't break anything. Unknown extra columns are ignored.
- Every row has `id` (UUID), `created_at`, `updated_at` (ISO instants, UTC), and `deleted_at` (soft delete: rows are never physically removed by normal use, so row numbers stay stable; a monthly `compact` job removes rows deleted more than 30 days ago).
- Dates are `YYYY-MM-DD` text (Asia/Colombo calendar dates). The UI shows DD/MM/YYYY.
- Money: `amount` as a plain number + `currency` (ISO code, default `LKR`).
- Lists (tags, offsets) are stored as comma-separated text: `tags = "car,insurance"`, `reminder_offsets = "7,3,1,0"`.
- Encrypted cells start with `enc:v1:` and are unreadable in the sheet. They are never searched, logged or sent to the browser in list responses.
- All writes use `valueInputOption=RAW`, so a value like `=IMPORTXML(...)` is stored as text, never run as a formula.
- Updates check `updated_at` first (optimistic concurrency) to avoid overwriting a hand edit made in the sheet meanwhile.
- A `_meta` tab stores `schema_version`; code-based migrations add tabs/columns when the app starts a newer version.

### 2.2 Tabs

| Tab | Columns (besides `id, created_at, updated_at, deleted_at`) |
|---|---|
| `vault_records` | `category` (IDENTITY / TAX / INSURANCE / VEHICLE / PROPERTY / BANKING / EDUCATION / MEDICAL / OTHER), `title`, `issuer`, `issue_date`, `expiry_date`, `notes`, `secure_notes` (enc), `tags`, `reminder_offsets`, `pinned` |
| `secure_fields` | `record_id`, `label`, `value` (enc), `mask_hint` (last 4, optional), `require_pin`, `pinned`, `sort_order` |
| `obligations` | `type` (INSURANCE / LOAN / CREDIT_CARD / UTILITY / SUBSCRIPTION / TAX / RENEWAL / CUSTOM), `title`, `provider`, `amount`, `amount_varies`, `currency`, `recurrence` (JSON), `start_date`, `end_date`, `total_installments`, `total_amount`, `reminder_offsets`, `auto_debit`, `vault_record_id`, `card_nickname`, `card_last4`, `statement_day`, `due_rule` (JSON), `status` (ACTIVE / PAUSED / ENDED), `notes`, `tags`, `for_other` + `for_whom` (v9: paid on someone else's behalf, left out of spending) |
| `due_items` | `source_type` (OBLIGATION / VAULT_EXPIRY / WARRANTY / RETURN_WINDOW / SERVICE / MEMO), `source_id`, `kind` (PAY / CONFIRM_DEBIT / STATEMENT / RENEW / EXPIRY / WARRANTY_END / RETURN_CLOSE / SERVICE / MEMO), `cycle_key`, `title`, `due_date`, `seq_no`, `expected_amount`, `currency`, `low_urgency`, `status` (OPEN / DONE / SKIPPED / CANCELLED), `snoozed_until`, `resolved_at` |
| `payments` | `due_item_id`, `obligation_id`, `paid_on`, `amount`, `currency`, `note`, `proof_attachment_id` |
| `invoices` | `store`, `purchase_date`, `total`, `currency`, `notes`, `tags` |
| `purchase_items` | `invoice_id`, `item_name`, `brand`, `model`, `serial_no`, `price`, `warranty_months`, `warranty_expiry` (computed), `return_deadline`, `service_interval_months`, `claimed_at`, `notes` |
| `memos` | `title`, `body`, `secure_body` (enc), `remind_on`, `pinned`, `tags` |
| | *(Built in Phase 4, schema v4.)* `warranty_expiry` is stored for reading the sheet by hand but always recomputed from the invoice date in the app; `claimed_at` is a `YYYY-MM-DD`. |
| `attachments` | `owner_type`, `owner_id`, `kind` (DOCUMENT / RECEIPT / WARRANTY_CARD / PROOF / PHOTO), `filename` (enc), `content_type`, `size_bytes`, `drive_file_id`, `sha256` |
| `push_subscriptions` | `endpoint`, `p256dh`, `auth`, `device_label`, `last_success_at`, `failure_count` |
| `notification_log` | `dedupe_key` (e.g. `2026-12-05:digest`), `channel`, `sent_at`, `item_count`, `status` |
| `audit_log` | `action`, `entity_type`, `entity_id`, `ip`, `user_agent`, `detail` (never secrets) |
| `settings` | key/value rows: `pin_hash`, `pin_failed_count`, `digest_time`, `minimal_notifications`, `ics_token_hash`, `timezone`, `default_currency` |
| `_meta` | `schema_version`, `created_at` |

**Why one `due_items` tab?** Every dated thing (bill occurrence, document expiry, warranty end, return window, service date, memo) becomes a row here: one timeline, one dashboard read, one digest, one ICS generator.

### 2.3 Store interface

```ts
interface Store {
  list<T>(table: Table, opts?: { includeDeleted?: boolean }): Promise<Row<T>[]>;
  batchList(tables: Table[]): Promise<Record<Table, Row<unknown>[]>>; // one Sheets batchGet
  get<T>(table: Table, id: string): Promise<Row<T> | null>;
  insert<T>(table: Table, rows: T[]): Promise<Row<T>[]>;
  update<T>(table: Table, id: string, patch: Partial<T>, expectedUpdatedAt: string): Promise<Row<T>>;
  softDelete(table: Table, id: string): Promise<void>;
}
```

- `SheetsStore` (production), `MemoryStore` (local dev, unit tests, Playwright). One shared contract test suite runs against both (Sheets version against a throwaway test spreadsheet, run manually).
- Reads are cached per request plus a 30-second in-memory cache per serverless instance; every write invalidates it.
- Rows are validated with zod on read; invalid rows go to the *Data issues* list.
- Google API calls retry on 429/5xx with exponential backoff.

---

## 3. API outline

Next.js route handlers under `/api`, JSON, all requiring a signed-in session **and** an unlocked PIN state (except where noted). Errors: `{ error: { code, message } }` with no internal details. Mutations use TanStack Query on the client.

| Area | Endpoints |
|---|---|
| Auth | `GET /api/auth/google` (start) · `GET /api/auth/callback/google` · `POST /api/auth/logout[?everywhere=1]` · `POST /api/auth/dev-login` (local only) · `POST /api/lock` · `POST /api/unlock` (PIN; allowed while locked) · `PUT /api/pin` · `POST /api/session/ping` · `GET /api/me` · `GET /api/health` |
| Vault | `GET/POST /api/vault` · `GET/PUT/DELETE /api/vault/[id]` · `POST /api/vault/[id]/fields` · `POST /api/vault/[id]/secure-notes` (reveal) · `PUT/DELETE /api/fields/[id]` · `POST /api/fields/[id]/reveal` (`{pin?, purpose: reveal\|copy}`, audit-logged; wrong PINs count towards the 5-try lockout) · `GET /api/pinned` |
| Files | `POST /api/attachments` (multipart, ≤ 4 MB) · `GET /api/attachments/[id]` (decrypts and streams, `Cache-Control: no-store`) · `DELETE /api/attachments/[id]` |
| Obligations | `GET/POST /api/obligations` · `GET/PUT/DELETE /api/obligations/[id]` · `GET /api/obligations/[id]/history` · `POST /api/obligations/[id]/status` |
| Timeline | `GET /api/due?from&to&status` · `GET /api/due/[id]` (includes renewal context) · `POST /api/due/[id]/pay` · `/done` · `/snooze` (`TOMORROW / IN_3_DAYS / NEXT_WEEK / date`) · `/skip` |
| Dashboard | `GET /api/dashboard` · `GET /api/calendar?month=2026-12` |
| Purchases | `GET/POST /api/invoices` · `GET/PUT/DELETE /api/invoices/[id]` (GET includes receipts and per-item warranty cards; PUT saves the invoice and its items as a whole) · `GET /api/items` (filtered in the browser) · `POST /api/items/[id]/claim` (`{claimedOn: date \| null}`) |
| Memos | `GET/POST /api/memos` · `GET/PUT/DELETE /api/memos/[id]` · `POST /api/memos/[id]/secure-body` (reveal, audit-logged) |
| Search | `GET /api/search?q&module&from&to` |
| Notifications | `GET /api/push/key` · `POST/DELETE /api/push/subscriptions` · `POST /api/push/test` · `GET/PUT /api/settings/notifications` · `POST /api/ics/rotate` (returns the URL once) · `DELETE /api/ics` |
| Public / system | `GET /api/ics/[token]` (token is the credential) · `GET /api/cron/daily` (only with `Authorization: Bearer $CRON_SECRET`, sent by Vercel Cron) |
| Admin | `GET /api/data-issues` · `GET /api/audit` · `POST /api/export` (Phase 6) |

---

## 4. Reminder engine

### 4.1 Daily run

```mermaid
flowchart TB
  CRON["Vercel Cron, daily 02:30 UTC<br/>(~08:00 Asia/Colombo)"] --> AUTHZ{CRON_SECRET ok?}
  AUTHZ -->|no| X[401]
  AUTHZ -->|yes| LOAD[batchGet: obligations, vault, purchases,<br/>memos, due_items, notification_log]
  LOAD --> MAT[Materialise: upsert due_items<br/>by source + kind + cycle_key,<br/>13-month horizon]
  MAT --> PICK["Pick today's items:<br/>due − offset = today, due today,<br/>overdue day 1 / every 7 days,<br/>snoozed_until = today"]
  PICK --> DEDUP{digest for today<br/>already in notification_log?}
  DEDUP -->|yes| DONE[stop]
  DEDUP -->|no| LOG[append log row status=SENDING]
  LOG --> SEND[Web Push digest to every subscription]
  SEND --> MARK[mark log row SENT; drop dead endpoints 404/410]
```

Materialisation also runs right after any create/edit of a dated record, so the dashboard is always current even before the next cron run.

- **One digest per day**, e.g. *"LifeVault: 3 due today, 1 overdue. Car insurance renewal, Dialog bill, …"* with a link to the dashboard. With "minimal notifications" on: *"LifeVault: 4 items need attention"*, no titles.
- **Idempotency:** the dedupe key `YYYY-MM-DD:digest` is written *before* sending. A retried or duplicated cron call finds it and stops. At worst a crash mid-send loses that day's push (the dashboard and ICS alarms still show it); it never sends twice.
- **Missed days:** if yesterday has no log row (cron outage), today's digest also lists anything whose reminder date fell on the missed day.
- **Optional safety net:** a free external scheduler (e.g. cron-job.org) can call the same endpoint with the secret; the dedupe key makes double calls harmless.

### 4.2 Materialisation rules

- Each dated source implements `specsFor(record, horizonEnd): DueSpec[]`.
- **Upsert key** `(source_type, source_id, kind, cycle_key)`. `cycle_key` comes from the *nominal* period (`2026-12`, `2027`, `seq-5`), never from the computed date, so changing a due-day updates rows instead of duplicating them.
- On edit, future `OPEN` rows that no longer match become `CANCELLED`. `DONE`/paid rows are never changed. Nothing is ever deleted; overdue rows stay `OPEN` until resolved.

### 4.3 Recurrence

| `recurrence.type` | Params | Rule |
|---|---|---|
| `MONTHLY_DAY` | `day` 1–31 | Clamped to month end (31 → 28/29 Feb, 30 Apr). |
| `EVERY_N_MONTHS` | `n`, anchor = `start_date` | anchor + k·n months, clamped. |
| `YEARLY` | `month`, `day` | 29 Feb → 28 Feb in non-leap years. |
| `ONCE` | `date` | Single item. |
| `RRULE` | RFC 5545 string | *Not built (yet).* The four named patterns cover every case so far; add only if a real need appears. |

- Always computed **from the anchor**, never from the previous occurrence (31 Jan → 28 Feb → 31 Mar, no drift).
- **Credit cards:** two items per cycle sharing a `cycle_key`: `STATEMENT` on `statement_day`, and `PAY`/`CONFIRM_DEBIT` on a fixed day (rolled into the next month when it falls before the statement day) or *statement date + N days*.
- **Installments:** `seq_no` 1..N, stop at count or `end_date`; progress = paid / total; remaining = total − paid.
- *(Built in Phase 3)* **Where tracking starts:** `start_date` is "the next due date LifeVault should remind you about", not when the bill started years ago, so adding an old bill never floods the dashboard with overdue items. Loans also store `installments_paid_before`, so numbering continues ("15 of 60") and progress is right.
- *(Built in Phase 3)* **Daily top-up without a cron:** the first API request of each day (Sri Lanka time) re-runs the materialiser for all sources and stores `settings.materialised_on`. This keeps the 13-month horizon full and picks up hand edits in the sheet. The Phase 5 cron will call the same code.
- *(Built in Phase 3)* **Paused/ended obligations** have their open items cancelled; resuming reopens the same rows (same `cycle_key`), so nothing is duplicated.
- *(Built in Phase 3)* **Document expiries** use `cycle_key = exp-<date>`: renewing (a new expiry date) cancels the old open item and creates a new one, while a handled ("done") expiry stays in history.
- **Auto-debit:** kind `CONFIRM_DEBIT` ("Confirm it was debited"), shown one urgency level lower.
- **Other dated sources:** vault `expiry_date` → `EXPIRY` (default offsets 90/30/7/0); warranty → `WARRANTY_END` (30/7); return deadline → `RETURN_CLOSE` (3/1/0); service interval → `SERVICE` (7/0); memo `remind_on` → `MEMO` (0).
- *(Built in Phase 4)* **Purchase and memo items** go through the same `DueSpec` → `planChanges` path (`purchaseItemSpecs`, `memoSpecs` in `reminders/specs.ts`); one purchase item is the source of up to three kinds. Cycle keys: `exp-<date>` (warranty end, like document expiries), `ret-<date>` (return deadline), `rem-<date>` (memo), and `svc-<n>` for the n-th service counted from the purchase date, so changing the interval or purchase date moves the same rows. Renaming an item or memo updates its open rows in place; changing a date replaces the open row; done/skipped rows are never touched. Offsets are fixed constants (`lib/warranty.ts`) for the Phase 5 digest; the dashboard and calendar show the items themselves.
- *(Built in Phase 4)* **No backfill flood:** warranty, return and service dates before the day the item was added (Sri Lanka date of `created_at`) are skipped, so typing in an old receipt doesn't create overdue items. A return window that has passed is cancelled by the next daily run instead of staying overdue (there is nothing left to do); a warranty that lapses while tracked stays overdue until marked handled, like a document expiry.
- *(Built in Phase 4)* **Claims:** a recorded claim (`claimed_at`) overrides the expiry: status *Claimed*, the open `WARRANTY_END` item is cancelled (withdrawing the claim reopens the same row); service reminders carry on.

### 4.4 Actions

- **Mark paid:** appends a `payments` row (date, amount, optional proof photo), sets the due item `DONE`. The next occurrence already exists, so it becomes the head automatically.
- **Done / Skip:** set status, record `resolved_at`.
- **Snooze:** sets `snoozed_until` (tomorrow, +3 days, next week, or a date). The due date doesn't change, so it still counts as overdue.
- **Undo:** every pay/done/skip shows an Undo action; it reopens the item and removes the recorded payment.
- **Urgency badges:** overdue · ≤ 3 days · ≤ 7 days · later (auto-debit one level lower).

### 4.5 Renewal view

`GET /api/due/[id]` for renewals/insurance returns the linked vault record (masked fields), its attachments (last year's policy), the provider, the last 3 payments, and the previous cycle's due item: one screen with *Mark paid* and *Upload new policy*.

### 4.6 ICS feed

`/api/ics/[token]`: all-day `VEVENT` per open due item (30 days back to 12 months ahead), stable `UID = <due_item_id>@lifevault`, `VALARM` per reminder offset, description = deep link only, no amounts if "minimal notifications" is on. Token: 32 random bytes, only its SHA-256 hash is stored, rotate/revoke from Settings.

### 4.7 Unit-test matrix (Vitest, pure functions)

Month-end clamping across all months, leap years (2028, 2100), yearly 29 Feb, every-3-months from 31 Jan, credit card fixed-day before/after statement day, statement + N days crossing month and year end, installment stop by count and by end date, variable amounts, snooze before/after due date, pay advancing the head, edit keeping paid history, `cycle_key` stability when the due-day changes, digest selection incl. missed-day catch-up, idempotent double cron call, Asia/Colombo date boundaries (cron at 02:30 UTC is the same calendar day in Colombo).

---

## 5. Security & privacy

### 5.1 Sign-in and sessions

- Google OIDC (code + PKCE + state + nonce; the PKCE verifier travels in an encrypted 10-minute cookie). Only `LV_ALLOWED_EMAIL` with `email_verified = true` gets in. Everyone else sees "Not allowed".
- Session: HS256 JWT in an `HttpOnly; SameSite=Lax` cookie (`__Host-` + `Secure` on HTTPS), 7-day max age, carrying a session id and a **session epoch**. "Sign out everywhere" and PIN lockouts bump the epoch in `settings`, which invalidates every session immediately. Keys for session, unlock and OAuth-state tokens are derived from `LV_SESSION_SECRET` with HKDF.
- Setup checklist requires **2-Step Verification on the Google account**.
- CSRF: `proxy.ts` rejects any non-GET `/api` request whose `Origin` header is missing or not our own origin (only `/api/lock` is exempt, since locking is harmless).

### 5.2 PIN quick-lock (server-enforced)

- 4–6 digit PIN, Argon2id hash stored in `settings`.
- Besides the session cookie, data routes require a short-lived signed **unlock cookie** (`lv_unlock`, HttpOnly, idle timeout `LV_PIN_IDLE_MINUTES`, default 5, refreshed on activity). Middleware returns `423 Locked` without it, and the UI shows the PIN screen.
- The client calls `POST /api/lock` after the idle time, and when the app comes back after **more than 30 seconds** hidden (iPhone app switcher, minimised window). A short grace period avoids locking every time you switch tabs to paste a copied number.
- Wrong PINs are counted in `settings.pin_failed_count` (persistent across serverless instances). After 5 → signed out, full Google sign-in required.
- Fields with `require_pin` need the PIN in every reveal request.

### 5.3 Encryption

- AES-256-GCM via Node `crypto`, random 12-byte nonce per value.
- Cell format: `enc:v1:<keyId>:<base64(nonce | ciphertext | tag)>`.
- **AAD** = `<tab>:<column>:<row id>`, so an encrypted cell copied into another row or column won't decrypt.
- Keys: `LV_MASTER_KEYS` = comma-separated `keyId:base64(32 bytes)`; `LV_ACTIVE_KEY_ID` selects the key for new writes. Old keys stay for reading.
- **Rotation:** add a new key, make it active, run `npm run keys:rotate` (re-encrypts every `enc:` cell and Drive file with the new key; data is small), then remove the old key. Steps in `docs/KEY-ROTATION.md`, covered by a test.
- **Files:** each file gets a random file key; the file is encrypted (AES-256-GCM) and uploaded to Drive as `<random>.bin`; the file key is stored encrypted in the `attachments` row. Original filenames are encrypted too.
- **Losing `LV_MASTER_KEYS` means losing every secret value and file.** Setup forces me to save it in my password manager.

### 5.4 Attachments

- Allowed: JPEG, PNG, WebP, PDF (checked by magic bytes), ≤ 4 MB after compression. Unknown types are refused even if the browser claims otherwise.
- *(Built in Phase 2)* Attachment bytes are served by `GET /api/attachments/[id]` directly, after the session + PIN-unlock checks, instead of separate signed URLs: same security (the cookie is required either way) with one less moving part. Images get `Content-Security-Policy: sandbox`; PDFs get a locked-down CSP without `sandbox`, because Chrome's PDF viewer refuses sandboxed documents.
- Each stored blob also has a SHA-256 in its row; a mismatch on download is reported as an integrity failure.
- Photos are re-encoded in the browser through a canvas (≤ 2560 px, ~80 % JPEG), which also **drops EXIF/GPS**. The server re-checks and strips any leftover EXIF before encryption.
- Downloads only via `/api/attachments/[id]` after session + PIN checks, with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, sanitised `Content-Disposition`.

### 5.5 Never store / never leak

- Card guard: Luhn-valid 13–19 digit runs in any free text → the API refuses with `CARD_NUMBER_DETECTED`; the UI says "Looks like a card number. Store only the last 4 digits." and requires explicit confirmation.
- SecureField labels like "CVV", "PIN", "OTP", "password" trigger a warning.
- No request/response body logging. Vercel function logs only contain route, status and a request id. Errors never echo input.
- Push and ICS payloads are built only from `due_items.title`, dates and amounts (amounts optional). Never secret values.
- The service worker never caches `/api/**`.
- Headers (via `proxy.ts`): strict CSP (`default-src 'self'`, nonce-based scripts with `strict-dynamic`, no third-party origins), HSTS on HTTPS, `Referrer-Policy: same-origin` (keeps the ICS token out of cross-site referrers; `no-referrer` was rejected because it makes browsers send `Origin: null` on form posts), `X-Frame-Options: DENY`, `Permissions-Policy`, COOP.
- **Audit log tab:** sign-ins, PIN failures and lockouts, secret reveals/copies, attachment downloads, ICS token changes, exports.

### 5.6 Backups and export

- Google Sheets keeps its own version history.
- **Weekly backup** (same daily cron, on Sundays): Drive `files.copy` of the spreadsheet into a `Backups` folder, keeping the last 8. Encrypted cells stay encrypted in the copies.
- **Export (Phase 6):** password-protected AES-256 ZIP (opens with 7-Zip on Windows) containing `data.json`, `obligations.csv`, `purchases.csv` and decrypted attachments; audit-logged.
- **Restore drill:** `npm run restore -- --from <backup spreadsheet id>` copies a backup over a fresh spreadsheet and points the app at it; documented in `docs/RESTORE.md` and tried once in Phase 6.

### 5.7 Before each phase is called done

OWASP Top 10 checklist for the new surface (every route checks session + PIN, input validated with zod, no secrets in responses), `npm audit --omit=dev`, Dependabot on, typecheck/lint/tests green.

---

## 6. Frontend & UX

- **Platforms:** iPhone (Safari and the Home Screen app) and Windows (Chrome/Edge tab and installed app) are equal targets. Screens are designed **mobile-first** and widened for desktop. Every phase is checked on the real iPhone via the Vercel URL, and Playwright runs each e2e test at both an iPhone viewport (WebKit engine) and a desktop viewport.
- **iPhone specifics, built in from Phase 1:**
  - `viewport-fit=cover` + `env(safe-area-inset-*)` padding (notch and home indicator), `apple-touch-icon`, `apple-mobile-web-app-*` meta, theme colour, splash-friendly manifest.
  - Inputs at ≥ 16 px font (stops Safari from zooming on focus), correct `inputmode` (numeric keypad for amounts and PIN), 44 px touch targets, no hover-only actions.
  - `100dvh` layouts so the Safari toolbar doesn't hide the bottom nav; bottom sheets instead of hover menus.
  - Photo input uses `accept="image/*"` with a "Take photo" option (`capture="environment"`); HEIC photos are converted to JPEG in the browser before upload.
  - PIN lock triggers on `visibilitychange`/`pagehide`, which is how iOS reports the app going to the background.
  - Google sign-in works inside the Home Screen app (it opens Google's page in-app and returns); this is checked in Phase 1.
- **Routes:** `/` dashboard · `/vault`, `/vault/[id]` · `/payments`, `/payments/[id]` · `/purchases`, `/purchases/[id]` · `/memos` · `/calendar` · `/due/[id]` (deep-link target, renewal view) · `/search` · `/settings` (PIN, notifications, ICS, devices, export, data issues, audit) · `/lock` · `/login`.
- **Desktop:** collapsible sidebar, tables with sorting/filters, drag-and-drop upload anywhere on a record, `Ctrl+K` command palette (search + quick add), keyboard-friendly forms.
- **iPhone / narrow screens:** 5-slot bottom bar Home · Vault · **[+]** · Payments · Purchases, with the + exactly in the middle. The top bar shows the brand, Lock and a ☰ menu (Memos, Calendar, Settings) on top-level pages, and a **back button named after its destination** ("‹ Vault") on inner pages, since a Home Screen app has no browser back button.
- **Quick Capture (+ / `Ctrl+K → New`):** 1) drop/choose a file (or skip) → 2) pick type (Document · Purchase · Payment · Memo) → 3) minimal form (title + one date + amount when relevant). Upload runs while I type.
- **SecureField UX:** masked `•••• 4821`; click → reveal for 30 s with a countdown; copy → toast "Copied" → clipboard cleared after 60 s, or on return to the tab, where the browser allows; ⋯ → edit label/value (the current value is never loaded into the form); PIN prompt for `require_pin` fields.
- **Dashboard:** 1) Overdue + next 14 days with urgency badges and Pay · Done · Snooze buttons; 2) expiring in the next 60 days (documents + warranties); 3) pinned quick-copy chips. (The quick-add row was removed: the + button covers it.)
- **Purchases:** Active / Expired filter, warranty progress bar, year filter for "what did I buy in 2026".
  - *(Built in Phase 4)* The list is the inventory of items (not invoices): filter chips All · Active · Expiring (≤ 30 days) · Expired · Claimed, a "Bought in <year>" select, text search over item, brand, model and store, and a bar of warranty time *remaining*. Each item opens its invoice (`/purchases/[id]#item-<id>`) with the receipt, every item, warranty cards per item and the claim action. Warranty expiry = purchase date + N months on the same day of the month, clamped to the month's end (31 Jan + 1 → 28/29 Feb), and the warranty covers that last day.
  - *(Built in Phase 4)* Memos have list, detail (`/memos/[id]`, with Done/Undo for its reminder and a reveal button for the encrypted secure text) and edit pages. Due items for purchases and memos deep-link to `/due/[id]`, which shows the product with its receipt, or the memo.
- **Notifications setup (Phase 5):** detects the device. On iPhone in plain Safari it shows the Share → Add to Home Screen walkthrough first; in the Home Screen app (or Edge/Chrome on Windows) it shows "Enable notifications" (must be a tap) and "Send test notification".
- **Install hint (Phase 1):** a dismissible banner on iPhone Safari explaining Add to Home Screen, and the browser's own install button on Windows.
- **Look:** indigo `#3B47C4` primary with amber `#F59E0B` for "due soon", neutral greys; app icon is a white keyhole on an indigo tile (`scripts/gen-icons.mjs`).
- **Forms:** required fields carry a red `*` (with a "* Required" note); missing or invalid fields get a red outline and a message under the field, and focus jumps to the first one. Secure-number labels are picked from a list of common ones or typed via "Custom label…".
- Light/dark mode (system default + manual), WCAG AA contrast, route-level code splitting.

---

## 7. Folder structure

```
/
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login, lock
│  │  ├─ (app)/            # dashboard, vault, payments, purchases, memos, calendar, due, search, settings
│  │  ├─ api/              # route handlers (see §3)
│  │  ├─ manifest.ts
│  │  └─ (public/sw.js)    # hand-written service worker (shell + push)
│  ├─ components/ui/       # shadcn
│  ├─ features/            # client components per module
│  ├─ lib/                 # dates, money, clipboard, idle-lock, card-guard (shared client/server)
│  ├─ server/
│  │  ├─ auth/  crypto/  audit/
│  │  ├─ google/           # sheets + drive clients, retry
│  │  ├─ store/            # Store interface, SheetsStore, MemoryStore, schema + migrations
│  │  ├─ files/  vault/  obligations/  purchases/  memos/
│  │  ├─ reminders/        # recurrence/, materialise.ts, digest.ts
│  │  ├─ notifications/    # push/, ics/
│  │  └─ search/
│  └─ proxy.ts             # session + PIN-lock gate, CSRF origin check, security headers
├─ scripts/                # google-auth.ts, gen-keys.ts, keys-rotate.ts, restore.ts, seed-fake.ts
├─ tests/                  # Vitest unit + store contract tests
├─ e2e/                    # Playwright
├─ docs/                   # DESIGN.md, SETUP-GOOGLE.md, DEPLOY.md, KEY-ROTATION.md, RESTORE.md, IPHONE.md
├─ .github/workflows/ci.yml
├─ vercel.json             # cron schedule
├─ .env.example
└─ README.md
```

---

## 8. Environment variables

| Variable | Example | Notes |
|---|---|---|
| `LV_STORE` | `memory` / `sheets` | `memory` for local dev and e2e |
| `LV_ALLOWED_EMAIL` | `me@gmail.com` | The only account allowed in |
| `LV_SESSION_SECRET` | 48 random bytes | **Secret.** Signs session/unlock cookies (separate keys derived with HKDF) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | | OAuth client (Google Cloud Console), used for sign-in and data; **secret** |
| `GOOGLE_REFRESH_TOKEN` | | **Secret.** From `npm run google:auth` (scope `drive.file`) |
| `LV_SPREADSHEET_ID` / `LV_DRIVE_FOLDER_ID` | | Printed by the setup script after it creates them |
| `LV_MASTER_KEYS` | `k2026a:BASE64…` | **Secret.** From `npm run keys:gen`; back it up |
| `LV_ACTIVE_KEY_ID` | `k2026a` | |
| `LV_PIN_IDLE_MINUTES` | `5` | |
| `CRON_SECRET` | random | **Secret.** Vercel sends it to the cron route |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | | Private is **secret**; `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | `mailto:you@example.com` | |
| `LV_TIMEZONE` / `LV_CURRENCY` | `Asia/Colombo` / `LKR` | |
| *(later)* `LV_TELEGRAM_BOT_TOKEN`, `LV_SMTP_*`, `LV_AI_*` | | Phase 7 |

All secrets live in Vercel project settings (encrypted) and a git-ignored `.env.local`. `.env.example` has placeholders only.

### One-time setup (documented step by step in `docs/SETUP-GOOGLE.md`)

1. Google Cloud project → enable Sheets API + Drive API → OAuth consent screen (External, scopes `openid email profile drive.file`, publishing status **In production**) → OAuth client (Web) with redirect URIs for `localhost:3000` and the Vercel domain.
2. `npm run google:auth` → browser consent → prints `GOOGLE_REFRESH_TOKEN`.
3. `npm run setup:sheets` → creates the *LifeVault DB* spreadsheet + Drive folders, writes headers, prints the ids.
4. `npm run keys:gen` → prints `LV_MASTER_KEYS`, `LV_ACTIVE_KEY_ID`, `LV_SESSION_SECRET`, `CRON_SECRET`. Save the master key in a password manager.
5. Push to GitHub, import into Vercel, paste env vars, deploy.

---

## 9. Phased plan

Each phase ends with all tests green, the security checklist, a summary with shortcuts/TODOs, and exact steps to try it locally and on the Vercel URL on **both** Windows (Chrome/Edge) and the iPhone (Safari + Home Screen app).

| Phase | Scope | Done when |
|---|---|---|
| **1. Foundation** | Next.js project, Tailwind + shadcn, mobile-first responsive layout (bottom nav + capture button on iPhone, sidebar on desktop), iPhone specifics from §6 (safe areas, icons, 16 px inputs, `dvh`), dark mode, PWA manifest + shell service worker + offline screen + install hint, Auth.js Google sign-in with email allowlist, PIN set/unlock/lock (server-enforced), `Store` interface + `MemoryStore` + `SheetsStore` + schema bootstrap, crypto module, audit log, setup scripts, CI (Playwright on WebKit iPhone + Chromium desktop), first Vercel deploy, `docs/IPHONE.md` | On both the PC and the iPhone I sign in with Google on the Vercel URL, set a PIN, install the app (Edge install / Add to Home Screen), and it locks when idle or sent to the background. The spreadsheet exists in my Drive. |
| **2. Vault** | Records, categories, tags, SecureFields (masked, reveal, copy, per-field PIN), card guard, encrypted Drive attachments with EXIF stripping and HEIC → JPEG conversion, camera capture on iPhone, drag-and-drop on desktop, pinned quick-copy, Quick Capture (document path) | I photograph my licence with the iPhone, store the number, and copy my TIN from the dashboard in two taps on either device. |
| **3. Payments & reminder engine** | Obligations (all types, variable amounts, auto-debit, installments, credit cards), recurrence engine + full test matrix, materialiser, vault expiries as due items, mark paid with proof, done/skip/snooze, overdue, dashboard, calendar month view | My insurance, loan and card bills show correct dates; marking paid moves to the next one. |
| **4. Purchases & memos** ✅ | Invoices with several items, warranty expiry + progress bar, return windows, service intervals, claims, inventory filters, memos with optional date | All three must-haves (vault, payments, warranties) work end to end. |
| **5. Notifications, search, renewal** ✅ | Vercel Cron daily digest + Web Push (Windows and the iPhone Home Screen app) + notification onboarding with the iOS walkthrough + test button, ICS feed (rotate/revoke, VALARM) for Outlook and iPhone Calendar, notification settings, global search + `Ctrl+K` (search icon on iPhone), renewal view, weekly sheet backup | I get the morning notification on both the PC and the iPhone, see items in Outlook and iPhone Calendar, and search finds "monitor" across modules. |
| **6. Hardening & export** | Encrypted export, restore script + drill, key rotation script + doc, OWASP pass, Lighthouse pass (mobile + desktop), Playwright e2e capture → reminder → mark paid in CI on both viewports, final docs | Restore drill done; rotation tested; README complete. |
| **7. Optional** | Telegram/email channels; AI receipt extraction (opt-in per upload, identity documents never sent by default, provider-agnostic, pre-fill only); "Ask my vault" over non-secret data; move to Postgres if Sheets becomes limiting | — |

### Phase 4 notes (deviations from the plan above)

- Items are edited through the invoice form (the whole invoice is saved at once), so there is no `PUT /api/items/[id]`; claims have their own route.
- Attachment owner types are `invoice` (kind `RECEIPT`), `purchase_item` (`WARRANTY_CARD`) and `memo` (`DOCUMENT`). Deleting an invoice or memo, or removing an item, trashes its files.
- `/memos/[id]` (detail) and `/purchases/new`, `/purchases/[id]/edit`, `/memos/new`, `/memos/[id]/edit` were added to the route list.
- The "no backfill flood" and "closed return window" rules in §4.3 are new; they follow the Phase 3 "where tracking starts" idea.
- The "Expiring in 60 days" card lists documents and warranties; ended warranties drop off 30 days after they end, claimed ones at once.

### Phase 5 notes (deviations from the plan above)

- **Schema v5:** `push_subscriptions` and `notification_log` tabs (columns as in §2.2). Settings keys `minimal_notifications`, `ics_token_hash`, `ics_created_at`.
- **Cron:** `vercel.json` schedules `GET /api/cron/daily` at `30 2 * * *` (08:00 Sri Lanka; Hobby fires somewhere within that hour). It needs `Authorization: Bearer $CRON_SECRET` (constant-time compare; a missing secret returns 503). The job tops up the timeline, sends the digest, and on Sundays copies the spreadsheet into `LifeVault/Backups` (keeps 8, older copies go to the Drive trash). Both are deduped by date in `notification_log`, so extra calls (or an external scheduler) are harmless.
- **Digest rules** (`notifications/digest.ts`, unit-tested): an open item is included when *due − offset = today*, on its due day, on the first overdue day and then every 7 days, or when its snooze ends. Snoozed items stay quiet. Missed days (no digest logged) are caught up, at most 7 days back. Offsets come from each source (obligation/document `reminder_offsets`, fixed ones for purchases and memos). The push carries titles and counts only, never amounts; *minimal notifications* sends just a count. `digest_time` was dropped: Hobby allows one fixed daily cron.
- **Push:** `web-push` with VAPID keys from env (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, optional `VAPID_SUBJECT`, which defaults to the app URL so no e-mail address goes to Apple/Google/Microsoft). Subscription endpoints must be on a browser push service host (FCM, Apple, WNS, Mozilla), so stored endpoints can't make the server call arbitrary URLs. 404/410 responses or 5 failures in a row drop a subscription. Without VAPID keys the app works and Settings says push isn't set up. `LV_PUSH_DRY_RUN=true` (refused on Vercel) records pushes for local dev and e2e.
- **Calendar feed:** management moved to `POST/DELETE /api/calendar-feed` (the feed itself stays at `GET /api/ics/[token]`), so the public `/api/ics/` prefix never covers a management action. Alarms ring at 09:00 on each reminder day (`TRIGGER` relative to the all-day start).
- **Search:** `GET /api/search?q&module` searches titles, issuers, providers, notes, tags, items (name, brand, model, serial, store) and memo text; all words required, title matches first, accent-insensitive. Encrypted cells are never searched. The `from`/`to` filters and a separate `/search` page were left out: the `Ctrl+K` palette (search icon in the iPhone top bar) covers it and also offers quick add.
- **Renewal view:** `/due/[id]` now also shows the linked document's files with upload ("Renewed? Add the new policy here").

### After Phase 5: to-dos and optional file encryption (schema v6)

- **To-dos** (`tasks` tab: `title`, `start_date`, `repeat` NONE/WEEKLY/MONTHLY/YEARLY, `reminder_offsets`, `notes`). Added from any calendar day ("Add to-do"), the To-dos page (☰ menu / sidebar), Quick Capture or `Ctrl+K`. They are a seventh dated source (`TASK` items) in the same engine, so they appear on Home, in the calendar, the morning push and the ICS feed, with Done / Snooze / Undo. Cycle keys: `on-<date>` for one-offs (moving the date replaces the open item), `wk-<n>` / `YYYY-MM` / `YYYY` for repeats (renaming or moving keeps the rows; monthly and yearly use the anchor rules of §4.3). Weekly repeats are kept 12 weeks ahead instead of 13 months; repeats before the day the to-do was added are skipped. Searchable by title and notes.
- **Optional file encryption.** Each upload now asks *Encrypted* or *Readable in Google Drive*. Readable files are stored as the normal photo/PDF in `LifeVault/Files` under their (sanitised) name and type, with the filename in plain text in the sheet and no file key; an `attachments.encrypted` column records the choice (blank = encrypted, so earlier files are unchanged). EXIF/GPS stripping, type sniffing, the 4 MB limit and the SHA-256 check apply either way; a readable file is also re-sniffed on download, so a file swapped in Drive can't be served as something else. The API defaults to encrypted when no choice is sent. Secure numbers, secure notes and memo secure text stay encrypted (only files became optional). Changing an existing file's mode isn't supported: delete and upload again.

### Links and code-only records (schema v7)

- **Links** are an attachment kind (`LINK`) with a new `attachments.url` column, so every place that takes files (documents, payment proofs, receipts, warranty cards, memos, the renewal view, and the create forms) also has **Add link**. Only `http(s)` addresses are accepted (bare `example.com` becomes `https://`); `javascript:`, `data:`, `file:` and `user:pass@` addresses are refused in the browser and on the server. Tiles open the page in a new tab with `noopener noreferrer`; the server never fetches the address. Links are stored in plain text, count with the owner's files, and are removed with it. The audit log records the host only.
- **No title needed for codes:** on a new vault record the Title may be left blank; it is then named after the first secure number's label (e.g. "OSA Mailer"), else the first file or link. Editing still requires a title.

### Known risks

- **Sheets API quota or latency:** mitigated by `batchGet`, caching and in-memory filtering; escape hatch is the Postgres `Store`.
- **Refresh token revoked** (password change, manual revoke, 6 months unused): the app shows a banner "Reconnect Google" and the cron run logs a failure; fix by re-running `npm run google:auth`.
- **Vercel Hobby cron timing is loose** (any minute within the hour) and once a day: digest may arrive 08:00–08:59. ICS alarms on devices are the backup.
- **Hobby plan terms:** free for personal, non-commercial use only. Fine for this app.
- **Master key loss = permanent loss** of secret values and files: setup makes backing it up a required step.
