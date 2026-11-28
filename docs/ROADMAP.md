# Roadmap and product decisions

Ideas from the product review of 28/11/2026, and what was decided about each.

## Future

- **Family sharing / emergency access.** A trusted person can see selected documents (for example insurance, IDs, bank contacts) — normally, or only after an emergency request you don't answer within a set time. Needs a second sign-in identity, per-record sharing, and an audit trail of what they opened.

## Done

- **Auto-lock you can set yourself**, separately for phones and computers (Settings → Auto-lock).
- **Home:** a Today card first, then one Coming up timeline (due items + document and warranty ends, nothing listed twice).
- **Phone bottom bar:** To-dos instead of Purchases (Purchases moved to ☰).
- **To-dos:** optional time of day (timed calendar alerts); daily to-dos remind on the day only.
- **Spending** page: last 12 months of payments and purchases, by month and category.
- **Warranty claim pack:** receipt, warranty card and a summary, shared in one go.
- **Scan pages:** several photos saved as one PDF.
- **Export everything** as a ZIP (PIN required; secrets only when ticked).
- **Settings:** Change PIN behind a button; calendar feed under Advanced; push notifications first.

## Decided against

- **A default for "Encrypted or readable in Drive".** Every upload keeps asking: the choice is made file by file.
- **Merging Memos and To-dos.** They're different things: memos are undated notes (websites to remember, things to study or buy some day); to-dos have dates.

## Held back (needs a decision)

- **Reading dates from a scanned receipt or ID.** Needs text recognition: either a ~10 MB on-device library (slow on a phone) or sending the image to an outside AI/OCR service (your document leaves LifeVault). Pick one before building it.
- **Offline pinned numbers.** Would store secret numbers on the phone, which LifeVault deliberately never does. Possible with a separate offline PIN and on-device encryption, but it weakens the "nothing on the device" rule. Decide whether it's worth it.
- **Auto-crop for scans.** Edge detection needs a large image library; pages are saved as photographed for now.
