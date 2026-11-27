# Step 1: store a Vercel token as a GitHub secret so CI can deploy.
# Step 2: load the app's settings into Vercel (npm run vercel:env).
Write-Host ""
Write-Host "STEP 1 of 2: Vercel token for GitHub" -ForegroundColor Cyan
Write-Host "  1. Open https://vercel.com/account/tokens"
Write-Host "  2. Create Token: name 'github-actions-lifevault', scope: your account, expiry: 1 year"
Write-Host "  3. Copy it, then paste it below (it won't be shown) and press Enter."
Write-Host ""
& 'C:\Program Files\GitHub CLI\gh.exe' secret set VERCEL_TOKEN --repo Danujan06/lifevault
if ($LASTEXITCODE -ne 0) { Write-Host "Setting the secret failed. Run this script again." -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "STEP 2 of 2: app settings in Vercel" -ForegroundColor Cyan
Write-Host "  Enter your Gmail address when asked. Press Enter to skip the Google values for now."
npm run vercel:env

Write-Host ""
Write-Host "All done. Save the master key shown above in your password manager, then type: cls" -ForegroundColor Green
Write-Host "Go back to the chat and say you're done."
