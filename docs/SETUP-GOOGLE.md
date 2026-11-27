# Google setup (one time, ~15 minutes)

LifeVault uses your Google account twice:

| What | Scopes | Where it's stored |
|---|---|---|
| **Sign-in** ("Sign in with Google") | `openid email profile` | Nothing stored; only `LV_ALLOWED_EMAIL` may sign in |
| **Data** (the spreadsheet and Drive files) | `drive.file`: only files LifeVault itself created | `GOOGLE_REFRESH_TOKEN` env var |

Both use the same OAuth client.

## 0. Turn on 2-Step Verification for your Google account

LifeVault has no password or 2FA of its own; it relies on Google's. Check at <https://myaccount.google.com/security>.

## 1. Create a Google Cloud project

1. Go to <https://console.cloud.google.com/> → project picker → **New project** → name it `LifeVault`.
2. **APIs & Services → Library**: enable **Google Sheets API** and **Google Drive API**.

## 2. OAuth consent screen ("Google Auth Platform")

1. **Branding**: app name `LifeVault`, your email as support and developer contact. No logo needed.
2. **Audience**: User type **External**. Add your Gmail address as a test user.
3. **Data access → Add or remove scopes**: add `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`, `.../auth/drive.file`.
4. **Audience → Publish app** (status **In production**).
   *Why:* apps left in "Testing" get refresh tokens that expire after 7 days, which would break the daily reminder job. These scopes are non-sensitive, so publishing does not need Google verification. Google will show an "unverified app" notice on the consent screen; that's expected for a private app. Click **Advanced → Go to LifeVault**.

## 3. OAuth client

**Clients → Create client** → type **Web application**, name `LifeVault web`.

Authorized redirect URIs (add all that apply):

```
http://localhost:3000/api/auth/callback/google
http://localhost:8765/oauth2callback
https://lifevault-pearl.vercel.app/api/auth/callback/google
```

(Add the Vercel URL after your first deploy; you can edit the list any time.)

Copy the **Client ID** and **Client secret**.

## 4–6. Connect (one script)

In the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\google-connect.ps1
```

It asks for your Gmail address, Client ID and Client secret, then:

1. opens Google's consent page for the data access token (`drive.file`) and saves `GOOGLE_REFRESH_TOKEN`,
2. creates **LifeVault/** in your Drive with **LifeVault DB** (the spreadsheet), **Files/** and **Backups/**, and saves their ids,
3. copies the Google values to Vercel (`npm run vercel:env`).

Everything is written to `.env.local` and sent to Vercel directly; secrets are never printed. Safe to re-run: existing values are kept, and an existing spreadsheet is only re-checked.

The individual steps are also available: `npx tsx scripts/google-setup.mts`, `npm run google:auth`, `npm run setup:sheets`, `npm run vercel:env`.

## 7. Try it locally against Google

In `.env.local` set `LV_STORE=sheets` and `LV_DEV_LOGIN=false`, then `npm run dev` and open <http://localhost:3000>. Sign in with Google, set your PIN, and look at the `settings` and `audit_log` tabs in the spreadsheet.

## If something goes wrong

| Symptom | Fix |
|---|---|
| `redirect_uri_mismatch` | The exact URL in the error must be in the client's redirect URIs (scheme, host, port, path). |
| "That Google account isn't allowed" | `LV_ALLOWED_EMAIL` must match the account you picked. |
| `google:auth` prints no refresh token | Remove LifeVault at <https://myaccount.google.com/permissions> and run it again. |
| App stops reading the sheet after ~7 days | The consent screen is still in Testing. Publish it (step 2.4) and re-run `npm run google:auth`. |
| `invalid_grant` errors | The refresh token was revoked (password change, manual removal, 6 months unused). Re-run `npm run google:auth` and update the env var in Vercel. |

## Hand-editing the spreadsheet

Allowed, with care:

- Don't rename tabs or the header row (row 1). Reordering columns is fine.
- Don't change the `id` column. Rows without an `id` are skipped and reported.
- Cells starting with `enc:v1:` are encrypted; editing them makes the value unreadable.
- Deleting is done by the app (it fills `deleted_at`); deleting rows by hand is fine but loses history.
