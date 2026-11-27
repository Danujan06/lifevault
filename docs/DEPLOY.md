# Deploying (GitHub → CI → Vercel)

Code lives in a private GitHub repository. Every push runs the pipeline in `.github/workflows/ci.yml`:

```
push / pull request
   └─ check   lint · typecheck · unit tests · npm audit
        └─ e2e   Playwright on desktop Chromium + iPhone WebKit
             └─ deploy   Vercel: main → production, pull request → preview URL
```

Nothing deploys unless every check passes. Vercel's own Git auto-deploy is switched off in `vercel.json` (`git.deploymentEnabled: false`), so the pipeline is the only way code reaches Vercel. Until the Vercel secrets below exist, the deploy job just skips with a notice and the checks still run.

Prerequisite for a *working* app (the pipeline itself doesn't need it): the Google setup in [SETUP-GOOGLE.md](SETUP-GOOGLE.md).

## 1. Create the Vercel project (once)

Make a free account at <https://vercel.com> (Hobby plan; sign up with GitHub is easiest). Then, in the project folder:

```powershell
npx vercel@67 login
```

```powershell
npx vercel@67 link --yes --project lifevault
```

This creates the project and writes `.vercel/project.json` (git-ignored) containing `orgId` and `projectId`.

## 2. Add the app's environment variables in Vercel

Easiest: run

```powershell
npm run vercel:env
```

It generates the secrets (session, cron, master encryption key) and sends them straight to Vercel as Sensitive values for Production and Preview, asks for your own values (press Enter to skip ones you don't have yet), and never replaces a variable that already exists, so run it again after the Google setup. It shows the new master key **once**: put it in your password manager.

Or add them by hand in Vercel → project **lifevault** → **Settings → Environment Variables**, for **Production** and **Preview**:

| Variable | Value |
|---|---|
| `LV_STORE` | `sheets` |
| `LV_ALLOWED_EMAIL` | your Gmail address |
| `LV_SESSION_SECRET` | from `npm run keys:gen` (a new value, not your dev one) |
| `LV_MASTER_KEYS` | same as local if you want to read data created locally; otherwise new |
| `LV_ACTIVE_KEY_ID` | the key id inside `LV_MASTER_KEYS` |
| `CRON_SECRET` | from `npm run keys:gen` (used from Phase 5) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth client |
| `GOOGLE_REFRESH_TOKEN` | from `npm run google:auth` |
| `LV_SPREADSHEET_ID` / `LV_DRIVE_FOLDER_ID` | from `npm run setup:sheets` |

Mark secret ones as **Sensitive**. Never set `LV_DEV_LOGIN` (it's ignored on Vercel anyway). The pipeline pulls these at build time with `vercel pull`.

## 3. Give GitHub permission to deploy

1. Create a token at <https://vercel.com/account/tokens> (scope: your account, expiry: 1 year; put a reminder in your calendar).
2. GitHub → repository → **Settings → Secrets and variables → Actions → New repository secret**, add:

| Secret | Value |
|---|---|
| `VERCEL_TOKEN` | the token from step 1 |
| `VERCEL_ORG_ID` | `orgId` from `.vercel/project.json` |
| `VERCEL_PROJECT_ID` | `projectId` from `.vercel/project.json` |

3. Re-run the latest workflow (**Actions → CI/CD → Run workflow**) or push any commit. The deploy job prints the URL in the run summary.

## 4. Finish Google sign-in

Add `https://<your-project>.vercel.app/api/auth/callback/google` to the OAuth client's redirect URIs (Google Cloud → Clients → LifeVault web). It can take a few minutes to apply.

## 5. Check

- Open the production URL → Sign in with Google → set a PIN.
- Windows: Edge/Chrome → install icon in the address bar → **Install**.
- iPhone: see [IPHONE.md](IPHONE.md).

## Day-to-day

| You do | What happens |
|---|---|
| Push to `main` | Checks → e2e → production deploy (about 6–8 minutes) |
| Open a pull request | Checks → e2e → preview deploy, URL shown on the PR's deployment |
| A check fails | Nothing is deployed; production keeps the previous version |

Sign-in on a preview URL only works if that URL is added to the Google OAuth redirect URIs. Usually it's easier to test previews with the dev sign-in locally and use production on the phone.

## Back up these values

Put `LV_MASTER_KEYS` (ideally all of the above) in your password manager. **If `LV_MASTER_KEYS` is lost, encrypted values and files can't be recovered.**
