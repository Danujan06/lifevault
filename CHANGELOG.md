# LifeVault changelog

Every change to the app is recorded here, newest first.
One row per change: the date, the type, and a short description in plain words.

**Types:** Feature · Fix · Security · Style · Docs · Test · CI · Chore

**Adding an entry:** put a new row at the top of the table, under the newest date heading (add a heading for today if there isn't one). Keep the description to one short line about what changed for the user, not how the code changed.

## 2026-12-24

| Date | Type | Description |
|------|------|-------------|
| 2026-12-24 | Feature | Secure numbers in the Vault can be edited: change the label or the value from the ⋯ menu |
| 2026-12-24 | Security | A copied secure number is now cleared from the clipboard even if you were in another window after 60 seconds (it clears when you come back); the message also warns that Windows clipboard history keeps its own copy |

## 2026-12-17

| Date | Type | Description |
|------|------|-------------|
| 2026-12-17 | Chore | Removed the Sampath Bank exchange rates (the bank's site doesn't let the app read them); other currencies are shown as they are again |

## 2026-12-16

| Date | Type | Description |
|------|------|-------------|
| 2026-12-16 | Feature | Payments can be marked "paying for someone else" (a friend's Koko or Mint Pay purchase): reminders stay, the money is left out of your spending |
| 2026-12-16 | Feature | USD and other currencies are counted in LKR at Sampath Bank's rate of the day; Settings shows the rates, when they were refreshed, and lets you type them in |
| 2026-12-16 | Docs | Added this changelog, rebuilt from the full git history |
| 2026-12-16 | Feature | Payments shows what you've paid this month or any other period |
| 2026-12-16 | Feature | Spending shows the average and total over the last 3 full months |
| 2026-12-16 | Feature | Forms keep what you typed when the app locks |
| 2026-12-16 | Security | PIN lockout follow-ups from code review |

## 2026-12-15

| Date | Type | Description |
|------|------|-------------|
| 2026-12-15 | Security | PIN lockout can't be bypassed by parallel or uncounted guesses |
| 2026-12-15 | Fix | Claude connector no longer masks digits inside an ID as a card number |
| 2026-12-15 | Feature | On/off switch for the Claude connector |
| 2026-12-15 | Feature | Finished one-off to-dos disappear after 3 days |
| 2026-12-15 | Security | Nothing from the vault reaches Claude; memos shown by default |
| 2026-12-15 | Security | Updated cross-spawn to 7.1.2 to clear a critical advisory |
| 2026-12-15 | Fix | No duplicate rows after a lost Google response; calendar links work at once (plus review fixes) |
| 2026-12-15 | Fix | Auto-lock, backup retry, duplicate payments, calendar link and digest status fixes (plus review fixes) |
| 2026-12-15 | Security | A flood of bad calls can't lock out the real Claude connector key |
| 2026-12-15 | Security | Claude connector security and code review fixes |
| 2026-12-15 | Fix | A daily to-do always keeps a next day open |
| 2026-12-15 | Feature | Settings: Connect Claude card with a key shown only once |
| 2026-12-15 | Security | Claude connector keeps secrets out and logs every call |
| 2026-12-15 | Feature | First Claude connector (MCP) endpoint with `get_today` |
| 2026-12-15 | Docs | Plan for connecting LifeVault to Claude through an MCP connector |

## 2026-12-12

| Date | Type | Description |
|------|------|-------------|
| 2026-12-12 | Feature | Home's task actions available in To-dos; seven-day total on Payments |
| 2026-12-12 | Fix | Push notifications sent with high urgency |

## 2026-12-11

| Date | Type | Description |
|------|------|-------------|
| 2026-12-11 | Docs | Plan for connecting LifeVault to Claude as a custom connector |
| 2026-12-11 | Fix | Notifications recover when the iPhone Home Screen app is re-added |

## 2026-11-28

| Date | Type | Description |
|------|------|-------------|
| 2026-11-28 | Fix | Date fields fit on iPhone, calmer background, Face ID for protected numbers |
| 2026-11-28 | Fix | Stronger iOS-style glass, softer glow, Face ID opens the passkey sheet directly |
| 2026-11-28 | Style | Neon blue glass theme, Hugeicons, wallet app icon, one-tap Face ID |
| 2026-11-28 | Docs | Roadmap: offline pinned numbers and scan auto-crop as future items; date reading from scans dropped |
| 2026-11-28 | Docs | User guide and roadmap for Home, spending, scans, claim pack and export |
| 2026-11-28 | Feature | Export everything as a ZIP |
| 2026-11-28 | Feature | Scan a multi-page document into one PDF |
| 2026-11-28 | Feature | Warranty claim pack for purchases |
| 2026-11-28 | Feature | Monthly spending from payments and purchases |
| 2026-11-28 | Feature | Change PIN behind a button; calendar feed moved under Advanced |
| 2026-11-28 | Feature | To-dos get an optional time of day; daily to-dos remind on the day only |
| 2026-11-28 | Feature | To-dos in the phone bottom bar; Purchases moved to the menu |
| 2026-11-28 | Feature | Home shows Today first, then one Coming up timeline |
| 2026-11-28 | Test | E2E test: files open in the in-app viewer and close again |
| 2026-11-28 | Docs | Roadmap with the product review decisions |
| 2026-11-28 | Feature | Auto-lock times you set yourself, for phone and computer |
| 2026-11-28 | Docs | iPhone guide: Face ID, file viewer and daily to-dos |
| 2026-11-28 | Fix | Browsers drop the old cached purple icon |
| 2026-11-28 | Fix | Photos and PDFs open in an in-app viewer with Close and Share |
| 2026-11-28 | Feature | Unlock with Face ID on phones |
| 2026-11-28 | Feature | Removed the Quick add row from Home (the + button covers it) |
| 2026-11-28 | Feature | Every-day repeat for to-dos |
| 2026-11-28 | Fix | Phone Back from a to-do opened on Home no longer 404s |
| 2026-11-28 | Docs | Links, code-only records and security review |
| 2026-11-28 | Feature | Codes can be saved without a title |
| 2026-11-28 | Feature | Save web links wherever files can be attached |
| 2026-11-28 | Fix | PIN kept when pinning, phone layout fixes; user guide added |
| 2026-11-28 | Docs | To-dos, optional file encryption and security review |
| 2026-11-28 | Feature | Choose encrypted or readable-in-Drive on every upload |
| 2026-11-28 | Feature | Reminders and to-dos can be added from the calendar |
| 2026-11-28 | Test | Fixed flaky ICS minimal-feed assertion |
| 2026-11-28 | Style | App icon and logo in the theme's teal |
| 2026-11-28 | Fix | QA findings from live testing |
| 2026-11-28 | Style | Back to the teal theme, keeping the keyhole icon |
| 2026-11-28 | Docs | Phase 5 design notes and security review |
| 2026-11-28 | Feature | Notification onboarding, calendar feed card, renewal files |
| 2026-11-28 | Feature | Global search with a Ctrl+K palette and iPhone search icon |
| 2026-11-28 | Feature | Daily digest, Web Push, ICS calendar feed and weekly backup |
| 2026-11-28 | Docs | Phase 4 design notes and security review |
| 2026-11-28 | Feature | Purchases and Memos pages; warranties on Home and calendar |
| 2026-11-28 | Feature | Invoices, items, claims and memos services with API routes |
| 2026-11-28 | Feature | Warranty maths and purchase/memo due items (schema v4) |
| 2026-11-28 | Fix | Amount box no longer squeezed by the currency picker on phones |
| 2026-11-28 | Test | Renewal E2E waits for the save redirect before navigating |
| 2026-11-28 | Docs | Phase 3 design notes and security review |
| 2026-11-28 | Feature | Payments UI, Home due list and calendar |
| 2026-11-28 | Feature | Reminders: obligations, recurrence engine and due-item timeline |
| 2026-11-28 | Feature | Custom labels for secure numbers and required-field marks |
| 2026-11-28 | Feature | iPhone back button, centred + and top-bar menu |
| 2026-11-28 | Style | Indigo theme and keyhole app icon |
| 2026-11-28 | Docs | Phase 2 design notes and security review |
| 2026-11-28 | Feature | Vault UI, pinned quick-copy and Quick Capture |
| 2026-11-28 | Feature | Encrypted vault records, secure fields and attachments |

## 2026-11-27

| Date | Type | Description |
|------|------|-------------|
| 2026-11-27 | CI | Manual runs on main treated as production deploys |
| 2026-11-27 | Fix | Setup scripts run as ES modules so top-level await works |
| 2026-11-27 | Feature | Public privacy page for the Google OAuth consent screen |
| 2026-11-27 | Chore | One-step Google connect script that keeps secrets out of the terminal |
| 2026-11-27 | Chore | Vercel connect helper; silenced shell-args warning |
| 2026-11-27 | CI | `vercel:env` helper; GitHub Actions updated to v7 |
| 2026-11-27 | CI | Deploy to Vercel from GitHub Actions after all checks pass |
| 2026-11-27 | Test | Unit and E2E suites, CI, setup and deployment docs |
| 2026-11-27 | Feature | Responsive app shell, lock/PIN screens and PWA |
| 2026-11-27 | Feature | Encrypted store, Google sign-in, sessions and PIN lock |
| 2026-11-27 | Chore | Scaffolded Next.js 16 app with Tailwind and shadcn/ui |
| 2026-11-27 | Docs | Product spec and approved design |
