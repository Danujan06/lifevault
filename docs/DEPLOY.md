# Deploying to Vercel

Prerequisites: the Google setup in [SETUP-GOOGLE.md](SETUP-GOOGLE.md) is done and works locally with `LV_STORE=sheets`.

## 1. Push the code to GitHub

Create a **private** repository and push `main`. `.env.local` is git-ignored; double-check with `git status` that it isn't staged.

## 2. Import into Vercel

1. <https://vercel.com/new> → import the repository. Framework: **Next.js** (auto-detected). Plan: **Hobby** (free, personal use).
2. Before the first deploy, open **Environment Variables** and add, for **Production** (and **Preview** if you want preview deploys to work):

| Variable | Value |
|---|---|
| `LV_STORE` | `sheets` |
| `LV_ALLOWED_EMAIL` | your Gmail address |
| `LV_SESSION_SECRET` | from `npm run keys:gen` (new value, not your dev one) |
| `LV_MASTER_KEYS` | same as local if you want to read data you created locally; otherwise new |
| `LV_ACTIVE_KEY_ID` | matches the key id in `LV_MASTER_KEYS` |
| `CRON_SECRET` | from `npm run keys:gen` (used from Phase 5) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth client |
| `GOOGLE_REFRESH_TOKEN` | from `npm run google:auth` |
| `LV_SPREADSHEET_ID` / `LV_DRIVE_FOLDER_ID` | from `npm run setup:sheets` |

Mark the secret ones as **Sensitive**. Do **not** set `LV_DEV_LOGIN` (it's ignored on Vercel anyway).

3. Deploy.

## 3. Finish Google sign-in

Add `https://<your-project>.vercel.app/api/auth/callback/google` to the OAuth client's redirect URIs (Google Cloud → Clients → LifeVault web). Changes can take a few minutes to apply.

## 4. Check

- Open `https://<your-project>.vercel.app` → Sign in with Google → set a PIN.
- Windows: Edge/Chrome → install icon in the address bar → **Install**.
- iPhone: see [IPHONE.md](IPHONE.md).

## Back up these values

Put `LV_MASTER_KEYS` (and ideally all of the above) in your password manager. **If `LV_MASTER_KEYS` is lost, encrypted values and files can't be recovered.**

## Updating

Push to `main` → Vercel deploys automatically. Pull requests get preview URLs (sign-in on a preview URL only works if that URL is added to the OAuth redirect URIs).
