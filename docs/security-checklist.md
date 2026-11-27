# Security checklist

Reviewed at the end of every phase against the OWASP Top 10 (2021). ✅ done · ⏳ later phase · ➖ not applicable.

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
