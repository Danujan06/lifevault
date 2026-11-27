# Connects LifeVault to your Google account and copies the values to Vercel.
# Secrets are saved to .env.local and sent to Vercel directly; they are never printed.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

function Has-Var($name) {
  if (-not (Test-Path .env.local)) { return $false }
  return [bool](Select-String -Path .env.local -Pattern "^\s*$name=\S" -Quiet)
}

Write-Host ""
Write-Host "STEP 1 of 4: OAuth client values" -ForegroundColor Cyan
Write-Host "  Paste the Client ID and Client secret from Google Cloud (Clients -> LifeVault web)."
npx tsx scripts/google-setup.mts
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host ""
Write-Host "STEP 2 of 4: allow LifeVault to use its own Drive files" -ForegroundColor Cyan
if (Has-Var "GOOGLE_REFRESH_TOKEN") {
  Write-Host "  Already have a refresh token in .env.local, skipping."
} else {
  Write-Host "  A browser opens. Pick your account. If Google says the app isn't verified, click Advanced -> Go to LifeVault, then Continue."
  npx tsx scripts/google-auth.mts
  if ($LASTEXITCODE -ne 0 -or -not (Has-Var "GOOGLE_REFRESH_TOKEN")) { Write-Host "No refresh token saved. Fix the error above and run this again." -ForegroundColor Red; exit 1 }
}

Write-Host ""
Write-Host "STEP 3 of 4: create the LifeVault spreadsheet and Drive folder" -ForegroundColor Cyan
if (Has-Var "LV_SPREADSHEET_ID") {
  Write-Host "  Spreadsheet already exists; re-applying the column layout only."
}
npx tsx scripts/setup-sheets.mts
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host ""
Write-Host "STEP 4 of 4: copy the Google values to Vercel" -ForegroundColor Cyan
node scripts/vercel-env.mjs
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host ""
Write-Host "All done. Go back to the chat and say you're done." -ForegroundColor Green
