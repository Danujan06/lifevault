# Security checklist

Reviewed at the end of every phase against the OWASP Top 10 (2021). ✅ done · ⏳ later phase · ➖ not applicable.

## Saved links — reviewed 28/11/2026

| OWASP | Check | Status | Notes |
|---|---|---|---|
| A01 Access control | `POST /api/attachments/link` calls `requireApi`; owner type allow-list; owner must exist | ✅ | e2e: locked session → 423. |
| A03 Injection / XSS | Only http(s) URLs (no `javascript:`/`data:`/`file:`), no userinfo, ≤ 2000 chars; rendered as `href` by React, `target=_blank rel=noopener noreferrer` | ✅ | Unit + e2e. |
| A10 SSRF | The server never requests a saved address | ✅ | |
| A09 Logging | `attachment.link` with the host only (URLs may carry private tokens) | ✅ | |

## To-dos and optional file encryption — reviewed 28/11/2026

| OWASP | Check | Status | Notes |
|---|---|---|---|
| A01 Access control | `/api/tasks` routes call `requireApi` | ✅ | e2e: a locked session gets 423. |
| A02 Crypto | **Changed by request:** files can be stored unencrypted ("Readable in Google Drive"). The choice is explicit on every upload, encrypted is the API default, and the UI says that anyone who gets into the Google account can see readable files | ⚠️ accepted | Secret values in the sheet (secure numbers, secure notes, memo secure text) remain encrypted. Earlier files keep their encryption. |
| A03 Injection | Readable files: type sniffed on upload and again on download, served with the same CSP/`nosniff`/`Content-Disposition` rules; Drive names sanitised | ✅ | Unit test: a file swapped in Drive for HTML is refused. |
| A04 Insecure design | Photos lose EXIF/GPS whether encrypted or not; card-number guard on to-do titles and notes | ✅ | Unit-tested. |
| A09 Logging | Audit: task create/update/delete; attachment uploads record "encrypted" or "readable" | ✅ | |

## Phase 5 (Notifications, calendar feed, search, backup) — reviewed 28/11/2026

| OWASP | Check | Status | Notes |
|---|---|---|---|
| A01 Access control | Search, push key/subscriptions/test, notification settings and calendar-feed management call `requireApi` | ✅ | e2e: locked session gets 423 on `/api/search`, `/api/settings/notifications`, `/api/push/key`. |
| | `/api/cron/daily` is public to the proxy but needs `Bearer $CRON_SECRET` (constant-time compare); denied calls are audit-logged | ✅ | e2e: missing/wrong secret → 401. No secret configured → 503, never "open". |
| | `/api/ics/<token>`: the URL is the credential; 32 random bytes, only SHA-256 stored, constant-time compare, rotate/revoke in Settings | ✅ | e2e: works without a session, a changed token → 404, turned off → 404. Management is on a separate, authenticated route. |
| A02 Crypto | Calendar token never stored or shown again after creation; responses `no-store` | ✅ | |
| A03 Injection | ICS text escaped and folded per RFC 5545; push payload is JSON; a notification tap only opens same-origin paths | ✅ | Unit-tested (escaping, folding with multi-byte characters). |
| | Search never reads encrypted cells | ✅ | Unit-tested with secure notes and memo secure text. |
| A04 Insecure design | Push and ICS carry titles and dates (ICS amounts only when not minimal); never secret values. Minimal mode removes titles from push and amounts from ICS | ✅ | Unit + e2e. |
| | Digest idempotency: dedupe row written before sending | ✅ | Unit + e2e: a second cron call the same day sends nothing. |
| A09 Logging | Audit: push subscribe/unsubscribe/test, notification settings, ICS rotate/revoke, every cron run (status and counts), denied cron calls, weekly backup success/failure | ✅ | |
| A10 SSRF | Push endpoints restricted to browser push services (FCM, Apple, WNS, Mozilla), https, default port | ✅ | Unit-tested, including look-alike hosts and a metadata IP. |

### Known limitations / follow-ups

- VAPID keys must be added to Vercel (`npm run vercel:env`) before push works in production; until then Settings says push isn't set up.
- Vercel Hobby cron timing is loose (08:00–08:59) and once a day; two calls racing within the same second could both pass the dedupe check (Sheets has no unique constraint).
- Push subscription keys (`p256dh`, `auth`) are stored in plain text: they only let someone who also holds the VAPID private key send to that browser.

## Phase 4 (Purchases, warranties and memos) — reviewed 28/11/2026

| OWASP | Check | Status | Notes |
|---|---|---|---|
| A01 Access control | Invoice, item, claim, memo and memo secure-text routes all call `requireApi` (session + epoch + PIN unlock) | ✅ | e2e: a locked session gets 423 on `/api/invoices`, `/api/items` and `/api/memos`. |
| | Receipts, warranty cards and memo files reuse the attachment pipeline: owner must exist, unlocked session to view | ✅ | Owner types stay an allow-list (`vault_record`, `payment`, `invoice`, `purchase_item`, `memo`), checked by zod in the route and by the service. |
| A02 Crypto | Memo secure text encrypted (AES-256-GCM, AAD `memos:secure_body:<id>`), never in list/detail responses, only via the reveal route | ✅ | Unit test asserts the stored cell is `enc:v1:` and the DTO doesn't contain the plaintext. |
| A03 Injection | All inputs validated with zod: real calendar dates, plain decimal prices, warranty 0–240 months, service 0–120, return deadline not before the purchase, item ids must belong to the invoice being edited | ✅ | An item id from another invoice is treated as a new item, never as an update of someone else's row. Spreadsheet writes stay RAW. |
| | Secure text is never searchable | ✅ | e2e: searching the secret finds nothing. |
| A04 Insecure design | Card-number guard on invoice notes, item notes, memo title/text/secure text | ✅ | Unit-tested; the UI asks for confirmation. Serial numbers are not guarded (structured field; false positives would be noisy). |
| | Edits can't rewrite history: done/skipped warranty, return, service and memo items are never changed | ✅ | Unit-tested (rename, new warranty length, new memo date, delete). |
| | Claims can't be future-dated or before the purchase | ✅ | Unit-tested. |
| A09 Logging | Audit: invoice create/update/delete (item count only), item claim/unclaim (with date), memo create/update/delete, memo secure-text reveal, every attachment upload/view/delete including files removed with an invoice or memo | ✅ | No prices, notes or secret values in the log. |

### Known limitations / follow-ups

- Purchase reminders created by the daily top-up still need the app to be opened once a day until the Phase 5 cron.
- Removed items' files go to the Drive trash; soft-deleted rows stay until the Phase 6 purge.
- `npm audit --omit=dev`: 0 vulnerabilities on 28/11/2026.

## Phase 3 (Payments and reminder timeline) — reviewed 28/11/2026

| OWASP | Check | Status | Notes |
|---|---|---|---|
| A01 Access control | Obligation, due-item, dashboard and attachment-listing routes all call `requireApi` | ✅ | e2e: a locked session gets 423 on `/api/obligations`, `/api/dashboard` and `/api/due`. |
| | Payment proofs reuse the attachment pipeline (owner must exist, unlocked session to view) | ✅ | Owner types are an allow-list (`vault_record`, `payment`). |
| A03 Injection | All inputs validated with zod (dates are real calendar dates, amounts are plain decimals, card last-4 is exactly 4 digits) | ✅ | Stored JSON (`recurrence`, `due_rule`) is parsed defensively; hand-edited bad JSON falls back to safe defaults. |
| A04 Insecure design | Only the last 4 card digits can be stored; notes on obligations and payments go through the card-number guard | ✅ | Unit-tested. |
| | History can't be rewritten by edits: paid/skipped items are never changed by the materialiser | ✅ | Unit-tested. |
| A09 Logging | Audit: obligation create/update/delete, pay, done, skip, snooze (with date), undo | ✅ | Amounts aren't logged. |

### Known limitations / follow-ups

- The daily top-up runs on the first request of the day; until notifications (Phase 5) nothing runs if you don't open the app.
- Custom RRULE schedules aren't supported (not needed so far).

## Phase 2 (Vault) — reviewed 28/11/2026

| OWASP | Check | Status | Notes |
|---|---|---|---|
| A01 Access control | Every vault, field, pinned and attachment route calls `requireApi` (session + epoch + PIN unlock) | ✅ | e2e: locked session gets 423 on `/api/vault` and `/api/pinned`; a signed-out browser gets 401 on an attachment URL. |
| | "Ask for PIN" fields need the PIN on every reveal/copy, server-side | ✅ | e2e: API returns `PIN_REQUIRED` without it. Wrong PINs count towards the same 5-try lockout as the lock screen, so reveal can't be used to brute-force the PIN. |
| A02 Crypto | Secure field values, secure notes, attachment names and per-file keys encrypted (AES-256-GCM, AAD per table/column/row) | ✅ | Unit tests assert no plaintext in stored rows. |
| | Attachments: per-file random key (envelope), blob bound to its row id via AAD, SHA-256 integrity check | ✅ | Drive only ever sees random `*.bin` names and ciphertext. |
| | Masking | ✅ | Hint (last 4) only for values ≥ 8 characters and never for "Ask for PIN" fields. |
| A03 Injection | File type sniffed from bytes; HTML/scripts refused; filenames sanitised; `Content-Disposition` escaped | ✅ | e2e: a script uploaded as `x.pdf` is rejected. Images served with CSP `sandbox` + `nosniff`. |
| | Spreadsheet formula injection | ✅ | Unchanged: all writes RAW. |
| A04 Insecure design | Never store card numbers / CVV / OTP | ✅ | Luhn-valid 13–19 digit runs need explicit confirmation; CVV/CVC/OTP labels are refused; PIN/password labels need confirmation. |
| | Photo privacy | ✅ | Browser re-encodes photos (drops EXIF/GPS, converts HEIC); server strips any remaining JPEG APP1/APP13/COM and PNG text/eXIf chunks. Unit-tested. |
| A05 Misconfiguration | Secrets responses `Cache-Control: no-store, private`; SW never caches `/api` | ✅ | |
| A09 Logging | Audit: create/update/delete of records and fields, every reveal and copy (with field label, never the value), denied reveals, file uploads/views/deletes | ✅ | Thumbnails (`?thumb=1`) aren't logged to keep the log readable. |
| Limits | Uploads ≤ 4 MB checked by `Content-Length`, form size and decoded bytes | ✅ | Vercel's own limit is 4.5 MB. |

### Known limitations / follow-ups

- Clipboard auto-clear is best effort: desktop browsers only, after 60 s or when the user next returns to the tab, and never if the tab is closed first; iOS doesn't allow it at all. Windows clipboard history (Win+V) keeps its own copy that a web page can't remove (stated in the UI).
- PDF metadata (author, creation tool) is not stripped.
- Deleted attachments go to the Drive trash (recoverable for 30 days) and soft-deleted rows stay in the sheet until the Phase 6 purge job.

## Phase 1 (foundation) — reviewed 27/11/2026

| OWASP | Check | Status | Notes |
|---|---|---|---|
| A01 Broken access control | Every page and API route requires a session | ✅ | `src/proxy.ts` (fast check) + `requirePage` / `requireApi` (full check incl. session epoch). |
| | Data APIs require the PIN-unlocked state | ✅ | `423 LOCKED` without a valid unlock cookie bound to the session id. e2e: `a locked session can't read data`. |
| | Only one account can sign in | ✅ | `LV_ALLOWED_EMAIL` + `email_verified`; required on Vercel. |
| | Dev sign-in can't reach production | ✅ | Refused whenever `VERCEL=1`; unit-tested. Memory store also refused on Vercel. |
| | Open redirects | ✅ | `safeNext()` only allows same-site relative paths; unit-tested. |
| A02 Cryptographic failures | Field encryption | ✅ | AES-256-GCM, random nonce, AAD binds value to table/column/row, versioned keys. |
| | Secrets only in env vars | ✅ | `.env*` git-ignored (except `.env.example` with placeholders). |
| | Cookies | ✅ | HttpOnly, SameSite=Lax, `__Host-` + Secure on HTTPS. |
| | HTTPS | ✅ | Vercel; HSTS sent on HTTPS requests. |
| A03 Injection | Spreadsheet formula injection | ✅ | All writes use `valueInputOption=RAW`; unit-tested. |
| | XSS | ✅ | React escaping; strict CSP with per-request nonce + `strict-dynamic`; no `dangerouslySetInnerHTML`. |
| A04 Insecure design | PIN brute force | ✅ | Attempts counted server-side in the store (survives serverless restarts); 5 failures revoke all sessions. |
| | Sign-in brute force | ➖ | Delegated to Google. |
| A05 Security misconfiguration | Security headers | ✅ | CSP, X-Frame-Options DENY, nosniff, Referrer-Policy same-origin, Permissions-Policy, COOP. e2e-tested. |
| | Error details | ✅ | API errors are generic with a reference id; logs record error names only. |
| | Search engines | ✅ | `robots: noindex`. |
| A06 Vulnerable components | `npm audit --omit=dev` in CI, Dependabot weekly | ✅ | 0 known vulnerabilities at Phase 1. |
| A07 Identification & auth failures | OIDC with PKCE + state + nonce, ID token verified (audience, signature) | ✅ | `google-auth-library`. |
| | Session revocation | ✅ | "Sign out everywhere" bumps a session epoch checked on every request. |
| A08 Software & data integrity | Lockfile committed, CI uses `npm ci` | ✅ | |
| A09 Logging & monitoring | Audit log tab: sign-ins, denied sign-ins, PIN set/change/fail/lockout, sign-outs | ✅ | Never contains secret values. Reveal/export events arrive with those features. |
| A10 SSRF | Server fetches only Google APIs with fixed hosts | ✅ | No user-supplied URLs are fetched. |
| CSRF | State-changing API calls require a same-origin `Origin` header | ✅ | e2e: cross-origin and missing-Origin POSTs get 403. `/api/lock` is exempt (harmless). |
| Offline cache | Service worker never caches `/api/**` | ✅ | e2e checks the SW source. |

### Known limitations / follow-ups

- Rate limiting of non-PIN API routes is not implemented: everything requires a signed session, and Google sign-in has its own protections. Revisit in Phase 6.
- The CSP allows `'unsafe-inline'` for **styles** (Radix/Sonner set inline positioning styles). Scripts remain nonce-only.
- Session cookies live 7 days; the PIN lock (5 min idle) is the day-to-day protection.
- The unlock cookie's idle window slides only on requests; the client also locks itself after the same idle time.
