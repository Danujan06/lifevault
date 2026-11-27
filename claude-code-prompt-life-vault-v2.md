# Claude Code Prompt — "LifeVault" Personal Life-Admin Assistant (v2)

> Paste everything below the line into Claude Code, from an empty project folder.

---

## 1. Role & product goal

You are a **product-minded senior full-stack engineer**. Don't just generate screens and tables. Question requirements that don't serve the goal, keep the system simple, and tell me when I'm over-building.

We're building **LifeVault**, a personal life-admin assistant for me, possibly my family later. It connects three things that usually live in different places:

1. **What I need to remember**: numbers, documents, purchases.
2. **Where the proof is**: photos, PDFs, receipts.
3. **What I need to do, and when**: pay, renew, claim.

Example: a warranty reminder opens straight to the receipt. An insurance renewal shows last year's policy and premium.

**Guiding principle:** the app must *reduce* what I have to remember. It must not become another thing I have to maintain. Fast capture, excellent search, and reliable reminders matter more than feature count. AI comes only after the basics are solid.

## 2. About me & constraints

- Backend developer: Spring Boot, PostgreSQL, React/TypeScript. Use this stack so I can maintain it long term.
- **Devices: iPhone + Windows PC.** No Mac and no Apple developer account. Build an installable **PWA**: Safari "Add to Home Screen" on the iPhone, Chrome/Edge on Windows.
- Located in Sri Lanka: default currency **LKR** (multi-currency allowed), timezone **Asia/Colombo**, dates DD/MM/YYYY.
- Sensitive personal data, so **security and privacy come before features**.
- Cheap hosting: one small VPS, everything in Docker Compose.

## 3. Architecture & stack

Build a **modular monolith**, not microservices. Modules: `vault`, `obligations`, `purchases`, `memos`, `reminders`, `files`, `auth`, `search`.

| Layer | Choice |
|---|---|
| Frontend | React + TypeScript + Vite, Tailwind + shadcn/ui, Lucide icons, TanStack Query |
| PWA | Manifest, service worker, offline read-only cache of non-secret data |
| Backend | Spring Boot 3 (Java 21), REST + OpenAPI, Spring Security |
| DB | PostgreSQL + Flyway |
| Files | Private S3-compatible storage (MinIO locally) behind a storage interface |
| Scheduler | Spring scheduler / Quartz, idempotent reminder jobs |
| Deploy | Docker Compose + Caddy (auto HTTPS) |

## 4. Modules & features

### 4.1 My Vault: documents & key numbers
- Categories: Identity (NIC, passport, licence), Tax (TIN), Insurance, Vehicle, Property, Banking, Education, Medical, Other. Plus free tags.
- Record: title, category, issuer/provider, issue date, expiry date, notes, tags, multiple attachments (photos/PDFs), and one or more **SecureFields** (label + value, e.g. "TIN", "Policy No.").
- SecureField UX: **masked by default (`•••• 4821`)**, tap to reveal (auto-hide after 30s), **one-tap copy with a toast**, and the clipboard clears after ~60s where the browser allows.
- **Pin** frequently used numbers (TIN, NIC) to the dashboard for quick copy.
- An expiry date creates reminders automatically (passport, licence, revenue licence).

### 4.2 Payments & commitments
- Types: insurance premium, loan/lease/installment, credit card, utility bill, subscription, tax, annual renewal, custom.
- Fields: title, type, amount (optional; can **vary** per occurrence, e.g. electricity), currency, recurrence (monthly on day N, every N months, yearly, custom RRULE), start/end date, total installments, reminder offsets (e.g. 7d/3d/1d/same day), **auto-debit flag**, linked Vault record (e.g. the policy document).
- **Auto-debit flag:** shows as lower urgency, and the reminder becomes "confirm it was debited" instead of "pay now".
- **Credit cards:** nickname + **last 4 digits only**, statement day and due day (fixed day *or* "N days after statement"). These are **two separate events** per cycle.
- **Loans/installments:** show progress ("Installment 5 of 12", remaining amount, end date).
- **Mark Paid / Done:** creates a PaymentRecord (date, amount, optional proof photo) and advances to the next occurrence. **Never just delete the reminder.** Overdue items stay visible until resolved.

### 4.3 Purchases & warranties
- Fields: item, brand/model, serial no., store, purchase date, price, warranty duration, **computed expiry**, return-window deadline, optional service interval, receipt + warranty-card photos, status (Active / Expiring soon / Expired / Claimed).
- One invoice can contain several items, each with its own warranty.
- UX: Active / Expired filter and a **progress bar of remaining warranty**. Reminders at 30d and 7d before expiry, and before the return window closes.
- Over time this becomes a **personal inventory**: "what did I buy in 2026", "what's still under warranty", "where did I buy the monitor and for how much".

### 4.4 Personal memos
- For anything else: important phone numbers, vehicle service history, house info, measurements, instructions, one-off "remind me on this date".
- Optional date/reminder, attachments, tags, pin.

## 5. Unified reminder engine (the heart of the app)

Every dated thing (obligation occurrence, document expiry, warranty end, return window, memo) produces **materialised reminder occurrences**, so all of them share one timeline and one notification pipeline.

Must support:
- Multiple offsets per item (7d, 3d, 1d, on the day).
- Recurrence including month-end edge cases: day 31 → last day of Feb, leap years, timezone.
- **Snooze** ("tomorrow", "in 3 days"), **Done**, overdue tracking.
- **Deep link to related info:** a reminder opens the receipt, policy, or previous payment.
- **Renewal view:** for renewals, show the previous document, provider, last premium/amount, and payment history so I can act right away.
- Idempotent delivery: no duplicate notifications after restarts.

### Delivery channels (layered, because no single channel is 100% reliable)
1. **Web Push (VAPID).** Works on an iPhone only when the PWA is installed to the Home Screen (iOS 16.4+) and notifications are allowed. Build an onboarding screen that walks me through this and a "send test notification" button.
2. **Telegram bot.** Reliable on any device. Link it with a one-time code. Messages contain titles/dates only, never secret values.
3. **Private iCalendar (.ics) feed.** Secret, revocable URL that I subscribe to from iPhone Calendar and Outlook on Windows, with VALARM alerts. Titles and dates only.
4. **Email** as a fallback.
5. The **in-app Upcoming dashboard** is always the source of truth. Don't promise that every push arrives.

Per-item and global channel preferences, plus quiet hours.

## 6. UI/UX

- **Mobile (iPhone):** bottom navigation (Home · Vault · Payments · Purchases · More) with a prominent centre **`+` Quick Capture** button: photo/PDF first, minimal form after. Respect safe areas and make it feel like a native app.
- **Desktop (Windows):** collapsible sidebar, wider tables, drag-and-drop upload, keyboard shortcut for search (Ctrl+K).
- **Dashboard:**
  1. Overdue + due in the next 14 days (colour-coded urgency badges: overdue / ≤3d / ≤7d / later).
  2. Warranties and documents expiring in the next 60 days.
  3. Pinned quick-copy numbers.
  4. Quick-add shortcuts: Document · Purchase · Payment · Memo.
- **Calendar** month view of everything due.
- **Global search** across titles, tags, notes, stores, providers, and SecureField *labels* (never decrypted values). Instant results with filters by module/category/date.
- Dark mode, accessible contrast, fast on a mid-range phone.

## 7. Security & privacy (non-negotiable)

- Auth: email + password (Argon2id) + **TOTP 2FA**. Short-lived sessions with refresh rotation; HttpOnly, Secure, SameSite cookies.
- **App PIN quick-lock (4–6 digits)** after inactivity and when the app returns from background. It's a convenience privacy screen, *not* a replacement for real auth: too many wrong PINs force a full re-login.
- **Field-level encryption** (AES-256-GCM, envelope encryption) for SecureField values and sensitive notes. Key comes from the environment/KMS, never the repo. Document key rotation.
- Attachments: encrypted at rest, served only through short-lived signed URLs after an auth check. Strip EXIF/GPS from photos.
- **Never store:** full card numbers, CVV, PINs, OTPs, or online-banking passwords. Detect card-number-like patterns in free text and warn.
- Secrets and file contents never appear in logs, error messages, analytics, push/Telegram/email/ICS payloads, or the offline cache.
- Rate limiting, lockout, audit log (logins, secret reveals, exports).
- OWASP Top 10 review and dependency scanning before each phase is called done.
- **Backups:** automated encrypted DB + file backups. User-facing **encrypted export** (JSON + files ZIP, CSV for obligations/purchases) and a **tested restore**.

## 8. AI features (Phase 6+; design for them now, build later)

- **Receipt/document extraction:** photo → vision model or OCR → structured JSON (`itemName`, `brand`, `purchaseDate`, `merchant`, `amount`, `warrantyMonths`; for insurance docs: `provider`, `policyNo`, `expiryDate`, `premium`). **Pre-fill only; I always confirm before saving.**
  - Provider-agnostic interface (OpenAI / Gemini / Claude / local Tesseract).
  - **Opt-in per upload.** Only receipts and documents I choose are sent. Identity documents (NIC, passport) are **never** sent to external AI by default. Make this clear in the UI.
- **"Ask my vault" assistant:** natural-language questions ("when does my laptop warranty end?", "how many installments are left on my phone?") answered from my records, with links to the source items. It works on non-secret metadata only, and it never reveals SecureField values in answers.
- Later: forward e-receipts to an inbox address to auto-create purchases.

## 9. Engineering expectations

- Monorepo: `/frontend`, `/backend`, `/infra`, `/docs`.
- Flyway migrations and **fake** seed data only.
- Tests:
  - Unit tests for recurrence/reminder calculations: month-end, leap year, timezone, "N days after statement", variable amounts, snooze, mark-paid advancing.
  - Integration tests for the APIs.
  - Playwright e2e for capture → reminder → mark paid.
- OpenAPI docs, `.env.example`, and a README covering local setup, VPS deployment, **installing the PWA on an iPhone and enabling notifications**, and linking Telegram and the calendar feed.
- Small commits with clear messages. Never commit secrets or real personal data.

## 10. How to work with me

1. **Don't write code yet.** Ask me up to 8 clarifying questions that would change the design.
2. Write `/docs/DESIGN.md` with:
   - an architecture diagram (Mermaid)
   - ERD / data model and Flyway plan
   - API outline
   - reminder engine design
   - security and encryption design
   - folder structure
   - env variables
   - phased plan
3. Wait for my approval, then build phase by phase:
   - **Phase 1:** skeleton, Docker Compose, CI, auth + 2FA + PIN lock, PWA shell with responsive nav.
   - **Phase 2:** Vault + SecureFields + encrypted attachments + pinned quick-copy.
   - **Phase 3:** Payments & commitments, credit cards, unified reminder engine, Upcoming dashboard, calendar view.
   - **Phase 4:** Notifications: Web Push + onboarding, Telegram, ICS feed, email.
   - **Phase 5:** Purchases & warranties, memos, global search, renewal view.
   - **Phase 6:** Export/backup/restore, hardening, OWASP pass, deployment docs.
   - **Phase 7 (optional):** AI receipt extraction, then the "ask my vault" assistant.
4. After each phase: run all tests, summarise what was built, list shortcuts/TODOs, and give exact steps to try it locally and on my iPhone.
