# LifeVault on iPhone

LifeVault is a web app (PWA). On iPhone it runs in Safari or, better, as a Home Screen app that opens full screen like a native app.

## Install

1. Open your LifeVault URL (e.g. `https://<your-project>.vercel.app`) in **Safari**. (Chrome on iPhone can't install web apps with notifications.)
2. Sign in with Google and set your PIN.
3. Tap **Share** (the square with an arrow) → scroll → **Add to Home Screen** → **Add**.
4. Open LifeVault from the Home Screen icon. You'll need to sign in once more: the Home Screen app keeps its own cookies, separate from Safari.

## What to expect

- **Locking:** by default the app locks after 5 minutes without use, and when you come back to it after more than 30 seconds in the app switcher or background. Change both in Settings → **Auto-lock** (phones and computers are set separately). Unlock with your PIN or Face ID. Five wrong PINs sign you out completely.
- **Face ID:** Settings → **Unlock with Face ID** → enter your PIN → **Use Face ID now**. After that, the lock screen opens Apple's passkey sheet by itself: tap **Use Passkey** and Face ID runs. (iPhone always shows that sheet for websites; only App Store apps can skip it.) Closed it by mistake? Tap **Unlock with Face ID**. The PIN still works if Face ID fails. Numbers marked *Ask for PIN* also use Face ID first when you tap Show or Copy; cancel it to type the PIN instead. Remove a phone in the same card.
- **Offline:** nothing is stored on the phone. Without a connection you'll see an "You're offline" screen.
- **Copying numbers (Phase 2):** copied values stay on the clipboard until you copy something else; iOS doesn't let web apps clear it later.
- **Notifications:** only work in the Home Screen app (iOS 16.4 or later). Open the Home Screen app → ☰ → Settings → **Enable notifications** → Allow, then **Send test notification**. One summary arrives each morning around 08:00. Plain Safari tabs can't receive web push; Settings shows the Add to Home Screen steps instead.
- **Calendar:** Settings → Calendar feed → **Create calendar link** → **Add to iPhone / Mac Calendar** subscribes iPhone Calendar to your due dates, with alarms. Keep the link private; create a new one (or turn it off) if it leaks.
- **Search:** the magnifier in the top bar searches documents, payments, purchases, memos and to-dos.
- **To-dos:** in Calendar, tap a day → **Add to-do** (one-off, or every day / week / month / year). A missed day of a daily to-do is dropped rather than shown as overdue. They show on Home and in the morning notification. All of them: ☰ → To-dos.
- **Opening files:** photos and PDFs open full screen inside the app. Tap **✕** to close, the share icon to send the file by Mail, WhatsApp or save it to Files, or the download icon.
- **Uploads:** every photo or PDF asks *Encrypted* (Drive shows a .bin) or *Readable in Google Drive* (a normal file you can open in the Drive app).

## Testing during development

Your PC's `http://localhost:3000` isn't reachable from the phone. Use the Vercel deployment (preview or production) to test on the iPhone; every push to GitHub creates one.

## Troubleshooting

| Problem | Fix |
|---|---|
| Google sign-in page opens and doesn't come back | Close the Home Screen app fully (swipe up in the app switcher) and open it again. If it persists, sign in once in Safari first. |
| Layout hidden behind the notch / home bar | Report it: the app should respect safe areas. Include iPhone model and iOS version. |
| Text fields zoom in when tapped | Report it: all fields should be at least 16px. |
| Stuck on an old version | Close the app fully and reopen; the update is picked up on the next launch. |
