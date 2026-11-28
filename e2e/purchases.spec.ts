import { expect, test, type Page } from "@playwright/test";
import { goto, resetStore, signInWithPin } from "./helpers";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP4z8DAwMDAxMDAwAAAHgQBBgDYjkMAAAAASUVORK5CYII=",
  "base64",
);

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

/** Today in Sri Lanka, plus n days, as YYYY-MM-DD. */
function day(n = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** The same day one year earlier: a 12-month warranty bought then ends on `end`. */
const yearBefore = (end: string) => `${Number(end.slice(0, 4)) - 1}${end.slice(4)}`;

async function fillItem(page: Page, n: number, v: { name: string; brand?: string; model?: string; price?: string; months?: string; returnBy?: string; service?: string }) {
  await page.locator(`#item-${n}-itemName`).fill(v.name);
  if (v.brand) await page.locator(`#item-${n}-brand`).fill(v.brand);
  if (v.model) await page.locator(`#item-${n}-model`).fill(v.model);
  if (v.price) await page.locator(`#item-${n}-price`).fill(v.price);
  if (v.months) await page.locator(`#item-${n}-warrantyMonths`).fill(v.months);
  if (v.returnBy) await page.locator(`#item-${n}-returnDeadline`).fill(v.returnBy);
  if (v.service) await page.locator(`#item-${n}-serviceIntervalMonths`).fill(v.service);
}

test("invoice with two items and a receipt: progress bars, filters, Home, calendar, done, snooze, claim", async ({ page }) => {
  test.setTimeout(90_000); // one long end-to-end journey
  await signInWithPin(page);
  // Warranty ends in 10 days (11 if that's a 29 Feb, which has no "year before").
  const left = day(10).endsWith("-02-29") ? 11 : 10;
  const warrantyEnd = day(left);
  const bought = yearBefore(warrantyEnd);

  // 1. Create the invoice, receipt photo first.
  await goto(page, "/purchases/new");
  await page.getByTestId("file-input").setInputFiles([{ name: "receipt.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.getByTestId("pending-files")).toContainText("receipt.png");
  await page.getByLabel("Store").fill("Abans");
  await page.getByLabel("Purchase date").fill(bought);
  await fillItem(page, 0, { name: "Washing machine", brand: "LG", model: "FV1409", price: "185000", months: "12", returnBy: day(2) });
  await expect(page.getByTestId("expiry-preview").first()).toHaveText(`Covered until ${dmy(warrantyEnd)}`);
  await page.getByRole("button", { name: "Add another item" }).click();
  await fillItem(page, 1, { name: "Microwave", brand: "Panasonic", price: "32500", months: "36" });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByTestId("storage-choice").getByRole("button", { name: /^Encrypted/ }).click();

  await expect(page).toHaveURL(/\/purchases\/[0-9a-f-]{36}$/);
  const invoiceUrl = page.url();
  await expect(page.getByRole("heading", { name: "Abans" })).toBeVisible();
  await expect(page.getByText("LKR 217,500.00")).toBeVisible(); // total = sum of prices
  await expect(page.getByTestId("attachment")).toHaveCount(1);
  await expect(page.getByTestId("attachment")).toContainText("receipt.jpg");
  await expect(page.getByTestId("attachment")).toContainText("Encrypted");
  const items = page.getByTestId("invoice-item");
  await expect(items).toHaveCount(2);
  await expect(items.filter({ hasText: "Washing machine" }).getByTestId("warranty-status")).toHaveText("Expiring soon");
  await expect(items.filter({ hasText: "Microwave" }).getByTestId("warranty-status")).toHaveText("Active");

  // 2. The inventory: progress bars and filters.
  await goto(page, "/purchases");
  const cards = page.getByTestId("item-card");
  await expect(cards).toHaveCount(2);
  await expect(page.getByRole("progressbar", { name: "Warranty time left for Washing machine" })).toBeVisible();
  const micro = page.getByRole("progressbar", { name: "Warranty time left for Microwave" });
  expect(Number(await micro.getAttribute("aria-valuenow"))).toBeGreaterThan(60);
  await expect(cards.filter({ hasText: "Washing machine" })).toContainText(`${left} days left`);

  await page.getByRole("button", { name: /^Expiring/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Washing machine");
  await page.getByRole("button", { name: /^Active/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Microwave");
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByLabel("Year bought").selectOption(bought.slice(0, 4));
  await expect(cards).toHaveCount(2);
  await page.getByLabel("Search purchases").fill("panasonic");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Microwave");
  await page.getByLabel("Search purchases").fill("abans");
  await expect(cards).toHaveCount(2);

  // 3. Home: one "Coming up" timeline (the warranty is listed once, not again as "expiring").
  await goto(page, "/");
  const warrantyRow = page.getByTestId("due-row").filter({ hasText: "Washing machine warranty ends" });
  await expect(warrantyRow).toContainText(`In ${left} days`);
  const returnRow = page.getByTestId("due-row").filter({ hasText: "Return window closes: Washing machine" });
  await expect(returnRow).toContainText("In 2 days");
  await expect(page.getByRole("link", { name: /Washing machine warranty \(warranty\)/ })).toHaveCount(0);

  // Deep link: the warranty item opens with the product and its receipt.
  await warrantyRow.getByRole("link").click();
  await expect(page).toHaveURL(/\/due\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("purchase-link")).toContainText("Washing machine");
  await expect(page.getByTestId("attachment")).toContainText("receipt.jpg");
  await page.getByTestId("purchase-link").click();
  await expect(page).toHaveURL(/\/purchases\/[0-9a-f-]{36}#item-/);

  // 4. Calendar shows the warranty end on its day.
  await goto(page, "/calendar");
  if (warrantyEnd.slice(0, 7) !== day(0).slice(0, 7)) await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("gridcell", { name: new RegExp(`^${dmy(warrantyEnd)},`) }).click();
  await expect(page.getByTestId("due-row").filter({ hasText: "Washing machine warranty ends" })).toBeVisible();

  // 5. Done and snooze from Home.
  await goto(page, "/");
  await returnRow.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Marked as handled")).toBeVisible();
  await expect(returnRow).toHaveCount(0);
  await warrantyRow.getByRole("button", { name: "More actions for Washing machine warranty ends" }).click();
  await page.getByRole("button", { name: "Snooze 3 days" }).click();
  await expect(page.getByText(/Snoozed until/)).toBeVisible();
  await expect(warrantyRow).toHaveCount(0);

  // 6. Claim: status changes and the warranty reminder is gone from the calendar.
  await goto(page, invoiceUrl);
  const washer = page.getByTestId("invoice-item").filter({ hasText: "Washing machine" });
  await washer.getByRole("button", { name: "Record a warranty claim" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Record claim" }).click();
  await expect(washer.getByTestId("warranty-status")).toHaveText("Claimed");
  await expect(washer).toContainText(`Claimed ${dmy(day(0))}`);
  await goto(page, "/purchases");
  await page.getByRole("button", { name: /^Claimed/ }).click();
  await expect(page.getByTestId("item-card")).toHaveCount(1);
  await expect(page.getByTestId("item-card")).toContainText("Washing machine");
  const res = await page.request.get(`/api/due?from=${day(0)}&to=${day(30)}`);
  const { items: due } = (await res.json()) as { items: { title: string; status: string }[] };
  expect(due.filter((d) => d.title === "Washing machine warranty ends")).toHaveLength(0);
});

test("the purchase form marks required fields", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/purchases/new");
  await page.getByLabel("Store").fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Enter the store")).toBeVisible();
  await expect(page.getByText("Enter the item")).toBeVisible();
  await expect(page).toHaveURL(/\/purchases\/new$/);
});

test("purchase and memo APIs need an unlocked session", async ({ page }) => {
  await signInWithPin(page);
  await page.request.post("/api/lock", { headers: { origin: new URL(page.url()).origin } });
  for (const path of ["/api/invoices", "/api/items", "/api/memos"]) {
    expect((await page.request.get(path)).status(), path).toBe(423);
  }
});
