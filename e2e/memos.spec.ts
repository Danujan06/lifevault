import { expect, test } from "@playwright/test";
import { goto, resetStore, signInWithPin } from "./helpers";

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

function day(n = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

test("a memo with a date appears on the timeline and can be marked done", async ({ page }) => {
  await signInWithPin(page);

  // Quick add on Home is live.
  await page.getByRole("link", { name: "Memo", exact: true }).first().click();
  await expect(page).toHaveURL(/\/memos\/new$/);
  await page.getByLabel("Title").fill("Renew gas cylinder");
  await page.getByLabel("Text", { exact: true }).fill("Litro dealer: 011 234 5678");
  await page.getByLabel("Remind me on").fill(day(3));
  await page.getByLabel("Secure text (encrypted)").fill("Gate code 4471");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page).toHaveURL(/\/memos\/[0-9a-f-]{36}$/);
  const memoUrl = page.url();
  await expect(page.getByRole("heading", { name: "Renew gas cylinder" })).toBeVisible();
  await expect(page.getByTestId("memo-reminder")).toHaveText(`Reminder ${dmy(day(3))}`);
  await expect(page.getByText("Gate code 4471")).toHaveCount(0);
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByText("Gate code 4471")).toBeVisible();

  await goto(page, "/");
  const row = page.getByTestId("due-row").filter({ hasText: "Renew gas cylinder" });
  await expect(row).toContainText("In 3 days");
  await row.getByRole("link").click();
  await expect(page.getByTestId("memo-link")).toContainText("Litro dealer");

  await goto(page, "/");
  await expect(row).toContainText("In 3 days");
  await row.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Marked done")).toBeVisible();
  await expect(row).toHaveCount(0);

  await goto(page, memoUrl);
  await expect(page.getByTestId("memo-reminder")).toHaveText(`Reminder ${dmy(day(3))} · done`);

  await goto(page, "/memos");
  await expect(page.getByTestId("memo-card")).toContainText("Renew gas cylinder");
  await page.getByLabel("Search memos").fill("litro");
  await expect(page.getByTestId("memo-card")).toHaveCount(1);
  await page.getByLabel("Search memos").fill("gate code");
  await expect(page.getByTestId("memo-card")).toHaveCount(0); // secure text is never searchable
});

test("Quick Capture offers Purchase and Memo", async ({ page }) => {
  await signInWithPin(page);
  await page.getByRole("button", { name: "Quick capture" }).filter({ visible: true }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("link", { name: /Purchase/ })).toHaveAttribute("href", "/purchases/new");
  await expect(sheet.getByRole("link", { name: /Memo/ })).toHaveAttribute("href", "/memos/new");
});
