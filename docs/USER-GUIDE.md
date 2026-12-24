# LifeVault user guide

LifeVault keeps your important documents, bills, purchases, notes and to-dos in one place, and reminds you before anything is due. Everything is stored in your own Google account (a Google Sheet and a Drive folder). Nobody else can sign in.

This guide is written from hands-on testing of the live app. Where the app refuses something on purpose, the guide says so, so you know it isn't a bug.

---

## 1. Getting in

### Sign in
Open the app and choose **Sign in with Google**. Only the one Google account the app was set up for can sign in. Any other account is turned away.

### Your PIN
The first time, you choose a **4–6 digit PIN**. After that, the app asks for it whenever it locks.

The app locks:
- after **5 minutes** without activity (by default),
- when you come back after being away for **30 seconds** or more (another app, another tab, a locked phone; by default),
- straight away when you tap **Lock now** (bottom of the sidebar, or in Settings).

Change both times in **Settings → Auto-lock**, separately for your phone and your computer ("Never" means only the idle time applies). On a phone you can also turn on **Face ID** in Settings and unlock with that instead of the PIN.

While it's locked, nothing can be read, not even by a page that is still open.

> **5 wrong PINs sign you out on every device.** The count includes PINs typed to reveal protected numbers. Sign in with Google again to get back in.

The PIN box only accepts digits, so letters and symbols are ignored as you type.

### Install it like an app
- **iPhone:** open the site in **Safari**, tap **Share → Add to Home Screen**. You need this for notifications on iPhone (iOS 16.4 or later).
- **Android / desktop Chrome or Edge:** use the install icon in the address bar, or **Menu → Apps → Install LifeVault**.

### On iPhone
- The bottom bar holds **Home, Vault, ＋, Payments and To-dos**. **Purchases, Memos, Calendar, Spending and Settings** are under the **☰** menu at the top right. Search and Lock now sit next to it.
- **＋** opens Quick capture (Document, Payment, Purchase, Memo, To-do). On forms, **Take photo** opens the camera directly.
- On long forms, **Save** and **Cancel** stay pinned above the bottom bar.
- In the Calendar, days with items show coloured dots. Tap a day to see its list underneath.
- By default the app locks when you switch away for more than 30 seconds, which happens often on a phone. Change it in Settings → Auto-lock, or turn on Face ID.

---

## 2. Home

Home is your daily overview:
- **Today.** What's overdue (in red, with how many days late) and what's due today. Each row has **Pay** (for bills) or **Done** (for everything else), and a **⋯** menu with Snooze and Skip.
- **Coming up.** One timeline: bills, to-dos and reminders in the next 14 days, plus documents and warranties that end within 60 days. Nothing is listed twice.
- **Pinned numbers.** Secure numbers you pinned, for one-tap copying.

Snoozed items disappear from Home until the snooze date, then come back.

---

## 3. Vault (documents and key numbers)

Use the Vault for your NIC, passport, licence, insurance policies, deeds, certificates and similar documents.

### Adding a document
**Vault → Add**, or **+ New → Document**.

| Field | What to know |
|---|---|
| Category | Identity, Tax, Insurance, Vehicle, Property, Banking, Education, Medical or Other |
| Title | **Required**, up to 120 characters. Spaces alone don't count. |
| Issuer / provider | Optional, e.g. "DMT" |
| Tags | Separate them with commas. Duplicates and blanks are removed automatically (`travel, Travel, travel` becomes `travel`). Up to 20 tags of 30 characters each. |
| Issue / expiry date | Expiry can't be before the issue date. Dates must be real (no 30 February). 29 February is fine in leap years. |
| Notes | Searchable. **Don't put secret numbers here.** |
| Secure notes | Encrypted and never searchable |

Reminders before expiry come **90, 30 and 7 days before, and on the day**.

### Secure numbers
Add numbers such as your NIC, passport, TIN or policy number under **Secure numbers**. They are encrypted and shown masked (`•••• 6543`).

- **👁 Show** reveals the number for 30 seconds, then hides it again.
- **Copy** copies it. On a computer, the clipboard clears itself after 60 seconds; if you're in another window by then, it clears when you come back to LifeVault (in Safari and Firefox, at your first click or key press there). Anything else you copied in between is cleared too. Keep the tab open, or nothing is cleared. On iPhone it doesn't clear, so do it yourself.
  - **Windows clipboard history (Win+V) keeps its own copy**, which no website can remove. Delete the entry there (**⋯ → Delete**), or turn history off in Windows **Settings → System → Clipboard**.
- **⋯ → Edit label or value** changes a saved number. The current value isn't shown in the form; leave **New value** empty to keep it.
- **Ask for PIN every time** makes the number need your PIN on every show or copy. **Turning this off also needs your PIN.**
- **Pin to Home** puts the number in Pinned numbers on Home. Pinning never changes the PIN setting: a protected number still asks for your PIN when you copy it from Home.

**What the app protects you from:**
- A full card number (anywhere in notes or numbers) makes the app ask *"Check before saving"*. Store only the **last 4 digits** of a card.
- Labels like **CVV, CVC or OTP are refused** outright.
- Labels that sound like a PIN or password (e.g. "Card security code") get a warning. You can save anyway if it's really something else.

### Files (photos and PDFs)
Attach a photo or PDF to any document, payment, purchase or memo.

- Accepted: **JPEG, PNG, WebP and PDF**, up to **4 MB** each. Photos are shrunk automatically before upload.
- Location and camera details are **removed from photos**. PDFs are kept exactly as they are.
- Each time you upload, you choose how the file is stored:
  - **Encrypted.** Only LifeVault can open it. In Google Drive it shows as an unreadable `.bin` file. Choose this for anything sensitive.
  - **Readable in Google Drive.** A normal photo or PDF you can open in Drive. Anyone who gets into your Google account can see it.
- If you don't choose, files are **encrypted**. **Don't upload** cancels without uploading anything.
- Each file shows **Encrypted** or **Readable**, its size and the date. Both kinds open normally inside LifeVault.
- Files that only pretend to be a photo or PDF (e.g. a renamed script or web page) are refused. So are empty files.
- Deleted files go to your **Drive trash for 30 days**.
- **Opening a file** shows it full screen inside LifeVault. **✕** closes it. The share icon sends the file itself (Mail, WhatsApp, Files) on phones; the download icon saves it.
- **Scan pages** turns several photos into one PDF: take one photo per page (or add photos), remove any bad ones, name it, and **Save as PDF**. It's then uploaded like any other file. Very long scans are shrunk to fit 4 MB; if it still doesn't fit, split it into two scans.

### Finding things
Type in the search box on the Vault page, or use the category chips. Search ignores capitals and accents ("cafe" finds "Café"). Encrypted numbers and secure notes are **never** searchable, by design.

---

## 4. Payments (bills, loans, cards, renewals)

**Payments → Add**, or **+ New → Payment**.

| Field | What to know |
|---|---|
| Type | Insurance, Loan, Credit card, Utility, Subscription, Tax, Annual renewal, Other |
| Name | **Required** |
| Amount | Like `4500`, `4,500` or `4500.50`. At most 2 decimals. Tick **Amount changes each time** for bills that vary. |
| Currency | LKR, USD, EUR, GBP, AUD, INR, AED or SGD |
| Repeats | Every month, every few months (2–60), every year, or just once |
| Next due date | The first one to be reminded about |
| Ends on | Optional. It can't be before the first due date. |
| Paid automatically | For standing orders. You'll be asked to *confirm it went through* instead of reminded to pay. |
| Remind me | 30, 14, 7, 3 or 1 day before, and/or on the day |
| Linked document | E.g. the insurance policy, so renewals open it directly |

**Month-end dates are handled for you.** A bill due on the 31st falls on the 30th in 30-day months and the 28th (or 29th) in February, then goes back to the 31st.

### Special types
- **Credit card:** enter the statement day and when payment is due, either a fixed day of the month or a number of days after the statement. You get a statement reminder and a separate payment reminder each month. Store only the **last 4 digits**.
- **Loan / installments:** enter the total number of payments and how many you've already paid. The app counts down the rest ("5 of 12").

### Paying, snoozing and skipping
- **Pay** asks for the date you paid, the amount, an optional note and an optional proof photo.
  - The payment date **can't be in the future**, and the amount **must be more than 0**.
  - An item can only be paid once.
- **Snooze** hides an item until tomorrow, in 3 days or next week. You can only snooze to a future date. A snoozed item still counts as overdue.
- **Skip** closes this one occurrence without a payment.
- **Undo / Reopen** reopens a paid or skipped item **and removes its payment record**.

Deleting a payment removes its upcoming reminders but **keeps your payment history**.

---

## 5. Purchases (receipts, warranties, returns, services)

**Purchases → Add**, or **+ New → Purchase**.

- **Store** and **purchase date** are required, plus **at least one item** (up to 50 per receipt).
- **Total** adds up the item prices if you leave it blank.
- For each item you can enter brand, model, serial number, price, **warranty (months, up to 240)**, **return deadline** (not before the purchase date) and a **service interval**.

The app tracks:
- **Warranty end.** A progress bar shows how much cover is left. Expiring warranties appear on Home under *Expiring in 60 days*.
- **Return window.** You're reminded before it closes.
- **Next service.** Repeats every N months from the purchase date.

### Warranty claims
On an item with a warranty, choose **Record a warranty claim**:
- The claim date can't be in the future, before the purchase, or after the warranty ended.
- Items without a warranty can't be claimed.
- A claim stops the warranty reminder. **Withdraw claim** brings it back.
- **Claim pack** gathers the receipt, the warranty card and photos, and a summary (item, model, serial number, store, dates) and opens the share sheet so you can send it all to the shop or service centre. On a computer the files download instead.

Filter the list with **All / Active / Expiring / Expired / Claimed** or by year, or search by item, brand, model or store.

---

## 6. Memos

Memos are for anything worth remembering: the Wi-Fi details, where the spare key is, an appliance's quirks.

- **Title** is required. The body can be up to 10,000 characters.
- **Secure text** is encrypted and needs a tap to reveal.
- **Remind on** gives the memo a date. It then shows on Home and in the calendar. A date that has already passed shows in red as overdue.
- Pin a memo to keep it at the top.
- Memo text is shown as plain text. Formatting symbols and links are displayed as typed, never run.
- The card-number check applies here too. A phrase like "OTP: 123456" is **not** detected, so please don't store one-time codes.

---

## 7. To-dos

To-dos are one-off or repeating personal reminders: *renew the gas, call the plumber, pay the school fees every month.*

Add one from:
- the **To-dos** page,
- **any day in the Calendar** (the to-do is created for that day),
- **+ New → To-do** (Quick capture),
- **Ctrl+K** (or the search icon on iPhone).

| Field | What to know |
|---|---|
| What to do | **Required**, up to 120 characters |
| Date | When it's due |
| Time | Optional. With a time, your subscribed calendar alerts you at that time |
| Repeat | Never, every day, weekly, monthly or yearly |
| Remind me | Up to 4 reminders, from 0 to 60 days before (daily to-dos: on the day only) |
| Notes | Up to 2,000 characters |

To-dos show on **Home, in the calendar and in the morning notification**, with **Done**, **Snooze** and **Undo** like other items.
- Marking a repeating to-do done schedules the next one ("Done; next one scheduled"). **Undo** brings the same one back.
- A monthly to-do on the 31st falls on the last day of shorter months (30 April, 28 February).
- A to-do dated in the past shows straight away as overdue.
- A to-do more than about a year away shows as **"Starts <date>"** until it comes within range of the reminders.
- To-dos have no amount, so they use **Done**, not Pay.
- A **daily** to-do shows today and tomorrow. A day you miss is dropped, not kept as overdue.
- The morning notification is sent once a day; for an alert at a to-do's exact time, subscribe to the calendar feed.
- The card-number check applies to to-do notes too.

---

## 8. Calendar

The Calendar shows everything with a date: bills, card statements, renewals, warranty ends, returns, services, memo reminders and to-dos.
- Use **‹ / ›** to change month and **Today** to come back.
- Tap a day to see its items. Busy days show "+N more".
- Tap a day, then **Add to-do**, to add a to-do with that date already filled in.

### Calendar feed (Outlook, iPhone or Google Calendar)
**Settings → Advanced: calendar feed → Create calendar link** gives a private link you can subscribe to. It includes alarms before each item and works even when the app isn't open.
- **Anyone with the link can see titles and dates.** Keep it private.
- Creating a new link, or turning the feed off, stops the old link in every calendar that uses it.
- With **Minimal notifications** on, amounts are left out of the feed.

### Spending
**Spending** (sidebar, or ☰ on iPhone) shows what went out each month over the last 12 months: payments you recorded with **Pay** (by the day you paid) and purchases (by purchase date).
- The tiles show the chosen month, the monthly average and the 12-month total.
- Tap a month's bar to see it broken down by category (insurance, loans, cards, purchases…).
- Amounts in other currencies are shown separately (pick the currency at the top); nothing is converted.

---

## 9. Search (Ctrl+K)

Press **Ctrl+K** (or **⌘K** on Mac, or tap the search icon on iPhone) to search everything at once: documents, payments, purchases, memos and to-dos.
- Every word must match (`fridge abans`), in any order. Capitals and accents don't matter.
- Use **↑ / ↓** and **Enter** to open a result, and **Esc** to close.
- Encrypted values are never searched.

---

## 10. Notifications and backups

- **Daily summary.** One notification a day, around **08:00 Sri Lanka time**, listing what's due, overdue or coming up. Turn it on in **Settings → Notifications**.
  - **Minimal notifications** show only a count ("4 items need attention"), with no titles.
  - On iPhone, notifications only work from the Home Screen app (see *Install it like an app*).
  - If Settings says notifications are *"not set up on the server yet"*, the server is missing its push keys. The calendar feed still works.
- **Weekly backup.** Every Sunday a copy of your data sheet is saved to your Drive. The last 8 copies are kept.

---

## 11. Settings

- **Appearance:** Light, Dark or System.
- **Auto-lock:** how long LifeVault may sit idle, and when it locks after you switch away, set separately for your phone and your computer.
- **Unlock with Face ID** (phones): use Face ID or fingerprint instead of typing the PIN. Needs your PIN to turn on; remove a device from the same card.
- **PIN lock:** **Change PIN** (you need the current one).
- **Export everything:** a ZIP of all your records (data.json) and every stored photo and PDF. Needs your PIN. Tick *Include secret numbers and secure notes* only if you'll keep the ZIP somewhere safe: they're in plain text.
- **Advanced: calendar feed:** see *Calendar feed* above.
- **Account:** Lock now, Sign out, or **Sign out everywhere** (every device, including this one).
- **About:** where your data lives (Google Sheets), timezone (Asia/Colombo), currency (LKR) and date format (DD/MM/YYYY).

---

## 12. Messages you might see

| Message | What it means |
|---|---|
| *Check before saving* | Something looks like a full card number or a PIN or password. Fix it, or confirm if it's really something else. |
| *"CVV" can't be stored* | CVVs, CVCs and one-time codes are never stored. |
| *Enter the amount, like 4500 or 4500.50* | At most 2 decimals and 12 digits |
| *The payment date can't be in the future* | Record payments on or before today |
| *This item is already resolved* | It was already paid, done or skipped. Use Undo to reopen it. |
| *Snooze until a future date* | Pick a date after today |
| *This was changed somewhere else* | You edited the same item in another tab or device. Reload and try again. |
| *Google is busy right now* | Google briefly limited requests. Wait a minute and try again. |
| *Only JPEG, PNG, WebP photos and PDF files are supported* | The file isn't (really) one of those types |
| *Files must be 4 MB or smaller* | Shrink or split the PDF |
| *Wrong PIN. N tries left* | After 5 wrong PINs you are signed out everywhere |

---

## 13. Good habits

- Store **only the last 4 digits** of cards, never CVVs, PINs or one-time codes.
- Turn on **Ask for PIN every time** for your most sensitive numbers.
- Upload sensitive scans as **Encrypted**. Use *Readable in Google Drive* only for things you'd be fine with anyone in your Google account seeing.
- Keep the **calendar feed link private**. If it leaks, create a new one.
- On iPhone, clear the clipboard after copying a number. On Windows, delete it from clipboard history (Win+V) too, or turn history off.
- Use **Sign out everywhere** if you lose a device.
