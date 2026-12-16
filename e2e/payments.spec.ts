import { expect, test, type Page } from "@playwright/test";
import { goto, resetStore, signInWithPin } from "./helpers";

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

async function apiPost(page: Page, path: string, data: unknown) {
  const res = await page.request.post(path, { headers: { origin: new URL(page.url()).origin }, data });
  expect(res.ok(), await res.text()).toBeTruthy();
  return res.json();
}

test("add a monthly bill, see it on Home, pay it, and find it in the history", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/payments/new");
  await page.getByLabel("Name").fill("Water bill");
  await page.getByLabel("Provider").fill("NWSDB");
  await page.getByRole("textbox", { name: "Amount" }).fill("1850");
  await page.getByLabel("Next due date").fill(day(3));
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page).toHaveURL(/\/payments\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Water bill" })).toBeVisible();
  await expect(page.getByText(/Monthly on the \d+(st|nd|rd|th)/)).toBeVisible();

  await goto(page, "/");
  const row = page.getByTestId("due-row").filter({ hasText: "Water bill" });
  await expect(row).toContainText("In 3 days");
  await expect(row).toContainText("LKR 1,850.00");
  await row.getByRole("button", { name: "Pay" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Amount (LKR)")).toHaveValue("1850");
  await dialog.getByLabel("Amount (LKR)").fill("1900.50");
  await dialog.getByLabel("Note").fill("Ref 77812");
  await dialog.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByText("Marked paid")).toBeVisible();
  await expect(page.getByTestId("due-row").filter({ hasText: "Water bill" })).toHaveCount(0);

  await goto(page, "/payments");
  await page.getByTestId("obligation-card").filter({ hasText: "Water bill" }).click();
  await expect(page.getByTestId("payment-row")).toContainText("LKR 1,900.50");
  await expect(page.getByTestId("payment-row")).toContainText("Ref 77812");
});

test("required fields on the payment form are marked and explained", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/payments/new");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Enter a name")).toBeVisible();
  await expect(page.getByText("Enter the amount, like 4500 or 4500.50")).toBeVisible();
  await expect(page.getByText("Enter the next due date")).toBeVisible();
  await page.getByText("Amount changes each time").click();
  await expect(page.getByText("Enter the amount, like 4500 or 4500.50")).toHaveCount(0);
  await expect(page).toHaveURL(/\/payments\/new$/);
});

test("credit card: statement and payment dates, card number never stored", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/payments/new");
  await page.locator("#type").selectOption("CREDIT_CARD");
  await page.getByLabel("Card name").fill("HNB Visa");
  await page.getByLabel("Last 4 digits").fill("4821");
  await page.getByLabel("Statement day").fill("20");
  await page.getByLabel("Due day of the month").fill("10");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: /HNB Visa/ })).toContainText("••4821");
  await expect(page.getByText("Statement on the 20th, due on the 10th")).toBeVisible();
  const upcoming = page.getByTestId("due-row");
  await expect(upcoming.filter({ hasText: "HNB Visa ••4821 payment" }).first()).toBeVisible();
  await expect(upcoming.filter({ hasText: "HNB Visa ••4821 statement" }).first()).toBeVisible();
});

test("snooze hides an item from Home; undo brings a payment back", async ({ page }) => {
  await signInWithPin(page);
  await apiPost(page, "/api/obligations", { type: "SUBSCRIPTION", title: "Netflix", amount: "2990", startDate: day(1) });
  await apiPost(page, "/api/obligations", { type: "UTILITY", title: "Electricity", amount: "", amountVaries: true, startDate: day(-2) });
  await goto(page, "/");

  const overdue = page.getByTestId("due-row").filter({ hasText: "Electricity" });
  await expect(overdue).toContainText("2 days overdue");
  await expect(page.getByText("1 overdue")).toBeVisible();

  const netflix = page.getByTestId("due-row").filter({ hasText: "Netflix" });
  await netflix.getByRole("button", { name: "More actions for Netflix" }).click();
  await page.getByRole("button", { name: "Snooze 3 days" }).click();
  await expect(page.getByText(/Snoozed until/)).toBeVisible();
  await expect(netflix).toHaveCount(0);

  await overdue.getByRole("button", { name: "Pay" }).click();
  await page.getByRole("dialog").getByLabel("Amount (LKR)").fill("4410");
  await page.getByRole("dialog").getByRole("button", { name: "Mark paid" }).click();
  await expect(overdue).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("due-row").filter({ hasText: "Electricity" })).toContainText("2 days overdue");
});

test("installment loans show progress and number each payment", async ({ page }) => {
  await signInWithPin(page);
  const { obligation } = await apiPost(page, "/api/obligations", {
    type: "LOAN",
    title: "Car loan",
    amount: "45000",
    startDate: day(5),
    totalInstallments: 12,
    installmentsPaidBefore: 9,
    autoDebit: true,
  });
  await goto(page, `/payments/${obligation.id}`);
  await expect(page.getByText("9 of 12 paid · 3 left")).toBeVisible();
  const rows = page.getByTestId("due-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Car loan · 10 of 12");
  await expect(rows.nth(2)).toContainText("Car loan · 12 of 12");
  await expect(rows.nth(0).getByRole("button", { name: "Confirm" })).toBeVisible();
});

test("a document expiring soon shows on Home and links to renewal", async ({ page }) => {
  await signInWithPin(page);
  const { record } = await apiPost(page, "/api/vault", {
    record: { category: "VEHICLE", title: "Revenue licence", expiryDate: day(10) },
    fields: [],
  });
  await goto(page, "/");
  const row = page.getByTestId("due-row").filter({ hasText: "Revenue licence expires" });
  await expect(row).toContainText("In 10 days");
  await row.getByRole("link").click();
  await expect(page).toHaveURL(/\/due\//);
  await page.getByRole("link", { name: /Renewed: update expiry date/ }).click();
  await expect(page).toHaveURL(new RegExp(`/vault/${record.id}/edit$`));
  await page.getByLabel("Expiry date").fill(day(375));
  await page.getByRole("button", { name: "Save changes" }).click();
  // Wait for the app's own redirect, so it doesn't race the next navigation.
  await expect(page).toHaveURL(new RegExp(`/vault/${record.id}$`));
  await goto(page, "/");
  await expect(page.getByTestId("due-row").filter({ hasText: "Revenue licence" })).toHaveCount(0);
});

test("the calendar shows items on their day", async ({ page }) => {
  await signInWithPin(page);
  await apiPost(page, "/api/obligations", { type: "SUBSCRIPTION", title: "Spotify", amount: "1200", startDate: day(0) });
  await goto(page, "/calendar");
  const todayCell = page.getByTestId("calendar-day").filter({ has: page.locator(".bg-primary.text-primary-foreground") });
  await expect(todayCell).toHaveAttribute("aria-label", /1 item/);
  await expect(page.getByTestId("due-row").filter({ hasText: "Spotify" })).toContainText("Due today");
});

test("the timeline APIs need an unlocked session", async ({ page }) => {
  await signInWithPin(page);
  await page.request.post("/api/lock", { headers: { origin: new URL(page.url()).origin } });
  for (const path of ["/api/obligations", "/api/dashboard", `/api/due?from=${day(0)}&to=${day(30)}`]) {
    expect((await page.request.get(path)).status(), path).toBe(423);
  }
});

test("on a phone the amount box has room next to the currency", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone-only layout check");
  await signInWithPin(page);
  await goto(page, "/payments/new");
  const currency = (await page.getByLabel("Currency").boundingBox())!;
  const amount = page.getByRole("textbox", { name: "Amount" });
  const box = (await amount.boundingBox())!;
  expect(currency.width).toBeLessThan(110);
  expect(box.width).toBeGreaterThan(120);
  await amount.fill("4500");
  await expect(amount).toHaveValue("4500");
});

test("Payments shows what's due in the next 7 days, per currency, and drops a bill once it's paid", async ({ page }) => {
  await signInWithPin(page);
  await apiPost(page, "/api/obligations", { type: "UTILITY", title: "Water", amount: "2000", startDate: day(2) });
  await apiPost(page, "/api/obligations", { type: "CUSTOM", title: "Rent", amount: "3500", startDate: day(5) });
  await apiPost(page, "/api/obligations", { type: "UTILITY", title: "Electricity", amount: "", amountVaries: true, startDate: day(3) });
  await apiPost(page, "/api/obligations", { type: "SUBSCRIPTION", title: "Netflix", amount: "990", startDate: day(12) }); // not this week
  await apiPost(page, "/api/obligations", { type: "SUBSCRIPTION", title: "Cloud", amount: "10", currency: "USD", startDate: day(1) });

  await goto(page, "/payments");
  const week = page.getByTestId("week-due");
  await expect(week).toContainText(/LKR\s5,500\.00 \+ USD\s10\.00 due \+ 1 bill awaiting an amount/);
  await expect(week).toContainText("Amount not known yet: Electricity");

  await goto(page, "/");
  await page.getByTestId("due-row").filter({ hasText: "Water" }).getByRole("button", { name: "Pay" }).click();
  await page.getByRole("dialog").getByLabel("Amount (LKR)").fill("2000");
  await page.getByRole("dialog").getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByText("Marked paid")).toBeVisible();

  await goto(page, "/payments");
  await expect(week).toContainText(/LKR\s3,500\.00 \+ USD\s10\.00 due/);
});

test("USD is counted in LKR at the rate in Settings; a Koko plan paid for a friend keeps its reminders but isn't spending", async ({ page }) => {
  await signInWithPin(page);

  // Rates typed in by hand (works whether or not Sampath's feed answers this test server).
  await goto(page, "/settings");
  const fx = page.getByTestId("fx-card");
  await expect(fx.getByText("Last refreshed")).toBeVisible();
  const manual = page.getByTestId("fx-manual-form");
  if (!(await manual.evaluate((d) => (d as HTMLDetailsElement).open))) await manual.locator("summary").click();
  await manual.getByLabel("O/D buying").fill("300");
  await manual.getByLabel("T/T buying").fill("301");
  await manual.getByLabel("T/T selling").fill("310");
  await manual.getByRole("button", { name: "Save rates" }).click();
  await expect(page.getByTestId("fx-row-USD")).toContainText("300.00");
  await expect(page.getByTestId("fx-manual")).toBeVisible();

  // A friend's Koko purchase, added through the form.
  await goto(page, "/payments/new");
  await page.getByLabel("Type").selectOption("LOAN");
  await page.getByLabel("Name").fill("Koko · phone");
  await page.getByRole("textbox", { name: "Amount" }).fill("10000");
  await page.getByLabel(/paying this for someone else/).check();
  await page.getByLabel("Who it's for").fill("Kasun");
  await page.getByLabel("Next due date").fill(day(2));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Paying for")).toBeVisible();
  await expect(page.getByText("Kasun · not counted in your spending")).toBeVisible();
  // Its reminder is still on Home.
  await goto(page, "/");
  await expect(page.getByTestId("due-row").filter({ hasText: "Koko · phone" })).toBeVisible();

  const { obligation: sub } = await apiPost(page, "/api/obligations", { type: "SUBSCRIPTION", title: "Cloud", amount: "20", currency: "USD", startDate: day(1) });
  await goto(page, "/payments");
  await expect(page.getByTestId("obligation-card").filter({ hasText: "Cloud" })).toContainText(/≈ LKR\s6,000\.00/);
  await expect(page.getByTestId("for-other-badge")).toHaveText("For Kasun");

  // Pay both.
  for (const title of ["Cloud", "Koko · phone"]) {
    await goto(page, "/");
    await page.getByTestId("due-row").filter({ hasText: title }).getByRole("button", { name: "Pay" }).click();
    if (title === "Cloud") await expect(page.getByRole("dialog")).toContainText(/≈ LKR\s6,000\.00/);
    await page.getByRole("dialog").getByRole("button", { name: "Mark paid" }).click();
    await expect(page.getByText("Marked paid")).toBeVisible();
  }
  expect(sub.id).toBeTruthy();

  await goto(page, "/payments");
  await expect(page.getByTestId("paid-total")).toHaveText(/^LKR\s6,000\.00$/);
  await expect(page.getByTestId("paid-for-others")).toContainText(/LKR\s10,000\.00 paid for others/);

  await goto(page, "/spending");
  await expect(page.getByTestId("spend-month-total")).toHaveText(/LKR\s6,000\.00/);
  await expect(page.getByTestId("spend-notes")).toContainText(/includes USD\s20\.00, converted to LKR/);
  await expect(page.getByTestId("spend-for-others")).toContainText(/Leaves out LKR\s10,000\.00/);
});
