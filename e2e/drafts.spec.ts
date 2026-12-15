import { expect, test } from "@playwright/test";
import { goto, lock, PIN, ready, resetStore, signInWithPin } from "./helpers";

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

async function unlock(page: import("@playwright/test").Page) {
  await page.getByLabel("PIN").fill(PIN);
  await page.getByRole("button", { name: "Unlock" }).click();
  await ready(page);
}

test("what you typed in a payment survives the lock, and is gone once saved", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/payments/new");
  // A loan: its extra fields only appear once the type is picked, so they test the restore order.
  await page.getByLabel("Type").selectOption("LOAN");
  await page.getByLabel("Name").fill("Car loan");
  await page.getByLabel("Provider").fill("Seylan");
  await page.getByRole("textbox", { name: "Amount" }).fill("42500");
  await page.getByLabel("Next due date").fill(day(5));
  await page.getByLabel("Number of payments").fill("60");
  await page.getByLabel("Notes").fill("Ask about early settlement");

  await lock(page);
  await expect(page).toHaveURL(/\/lock\?next=%2Fpayments%2Fnew$/);
  await unlock(page);
  await expect(page).toHaveURL(/\/payments\/new$/);

  await expect(page.getByText("Restored what you were typing")).toBeVisible();
  await expect(page.getByLabel("Type")).toHaveValue("LOAN");
  await expect(page.getByLabel("Name")).toHaveValue("Car loan");
  await expect(page.getByLabel("Provider")).toHaveValue("Seylan");
  await expect(page.getByRole("textbox", { name: "Amount" })).toHaveValue("42500");
  await expect(page.getByLabel("Next due date")).toHaveValue(day(5));
  await expect(page.getByLabel("Number of payments")).toHaveValue("60");
  await expect(page.getByLabel("Notes")).toHaveValue("Ask about early settlement");

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/payments\/[0-9a-f-]{36}$/);
  await goto(page, "/payments/new");
  await expect(page.getByLabel("Name")).toHaveValue("");
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("lv-draft:")))).toEqual([]);
});

test("a memo's secure text is never kept in a draft", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/memos/new");
  await page.getByLabel("Title").fill("Locker");
  await page.getByLabel("Secure text (encrypted)").fill("Gate code 4471");
  const stored = await page.evaluate(() => sessionStorage.getItem("lv-draft:memo:new") ?? "");
  expect(stored).toContain("Locker");
  expect(stored).not.toContain("4471");

  await lock(page);
  await unlock(page);
  await expect(page.getByLabel("Title")).toHaveValue("Locker");
  await expect(page.getByLabel("Secure text (encrypted)")).toHaveValue("");
});

test("Cancel and Discard drop the draft", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/payments/new");
  await page.getByLabel("Name").fill("Gym");
  await lock(page);
  await unlock(page);
  await expect(page.getByLabel("Name")).toHaveValue("Gym");
  await page.getByRole("button", { name: "Discard" }).click();
  await ready(page);
  await expect(page.getByLabel("Name")).toHaveValue("");

  await page.getByLabel("Name").fill("Gym again");
  await page.getByRole("button", { name: "Cancel" }).click();
  await goto(page, "/payments/new");
  await expect(page.getByLabel("Name")).toHaveValue("");
});
