import { expect, test, type Page } from "@playwright/test";
import { goto, resetStore, signInWithPin } from "./helpers";

const CRON = "e2e-cron-secret-not-used-anywhere-else";

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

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

const fakeDevice = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${name}`,
  keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) },
  deviceLabel: name,
});

test("daily cron: secret required, one digest per day to every device", async ({ page, request }) => {
  await signInWithPin(page);
  await apiPost(page, "/api/obligations", { type: "UTILITY", title: "Dialog bill", amount: "3200", startDate: day(0) });
  await apiPost(page, "/api/push/subscriptions", fakeDevice("Test phone"));

  expect((await request.get("/api/cron/daily")).status()).toBe(401);
  expect((await request.get("/api/cron/daily", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);

  const first = await request.get("/api/cron/daily", { headers: { authorization: `Bearer ${CRON}` } });
  expect(first.status()).toBe(200);
  expect((await first.json()).digest).toMatchObject({ status: "SENT", itemCount: 1, sent: 1 });
  const { pushes } = await (await request.get("/api/dev/pushes")).json();
  expect(pushes.at(-1).payload).toMatchObject({ title: "LifeVault", body: "1 due today: Dialog bill", url: "/" });
  expect(JSON.stringify(pushes)).not.toContain("3200");

  const again = await request.get("/api/cron/daily", { headers: { authorization: `Bearer ${CRON}` } });
  expect((await again.json()).digest.status).toBe("ALREADY_RAN");
});

test("notification settings: device onboarding, test push, minimal mode", async ({ page }, info) => {
  await signInWithPin(page);
  await goto(page, "/settings");
  const card = page.getByTestId("notifications-card");
  if (info.project.name === "iphone-webkit") {
    // Plain Safari on iPhone: explain Add to Home Screen first.
    await expect(card.getByTestId("ios-walkthrough")).toContainText("only work from the Home Screen app");
  } else {
    await expect(card.getByRole("button", { name: "Enable notifications" })).toBeVisible();
  }
  await expect(card.getByRole("button", { name: "Send test notification" })).toHaveCount(info.project.name === "iphone-webkit" ? 0 : 1);

  await apiPost(page, "/api/push/subscriptions", fakeDevice("Windows · Edge"));
  await page.reload();
  await expect(card.getByTestId("push-devices")).toContainText("Windows · Edge");
  const test = await apiPost(page, "/api/push/test", {});
  expect(test).toMatchObject({ sent: 1, failed: 0 });

  await card.getByText("Minimal notifications").click();
  await expect(card.getByRole("checkbox")).toBeChecked();
  const s = await (await page.request.get("/api/settings/notifications")).json();
  expect(s.minimal).toBe(true);

  await card.getByRole("button", { name: "Remove Windows · Edge" }).click();
  await expect(card.getByTestId("push-devices")).toHaveCount(0);
});

test("calendar feed: secret link works without signing in, and stops when turned off", async ({ page, browser }) => {
  await signInWithPin(page);
  await apiPost(page, "/api/obligations", { type: "INSURANCE", title: "Car insurance", amount: "48500", startDate: day(5), recurrence: { type: "YEARLY" } });
  await goto(page, "/settings");
  // The feed is an advanced option, folded away by default.
  await page.getByTestId("advanced-settings").locator("summary").click();
  const card = page.getByTestId("calendar-feed-card");
  await card.getByRole("button", { name: "Create calendar link" }).click();
  const url = await card.getByLabel("Calendar link").inputValue();
  expect(url).toMatch(/\/api\/ics\/[A-Za-z0-9_-]{43}$/);
  await expect(card.getByRole("link", { name: "Add to iPhone / Mac Calendar" })).toHaveAttribute("href", /^webcal:/);

  const outsider = await browser.newContext();
  const res = await outsider.request.get(url);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/calendar");
  const ics = await res.text();
  expect(ics).toContain("SUMMARY:Car insurance");
  expect(ics).toContain("BEGIN:VALARM");
  expect((await outsider.request.get(url.replace(/.{4}$/, "AAAA"))).status()).toBe(404);

  page.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: "Turn off" }).click();
  await expect(card.getByRole("button", { name: "Create calendar link" })).toBeVisible();
  expect((await outsider.request.get(url)).status()).toBe(404);
  await outsider.close();
});

test("global search finds things across modules (Ctrl+K on desktop, search icon on iPhone)", async ({ page }, info) => {
  await signInWithPin(page);
  await apiPost(page, "/api/invoices", { store: "Singer", purchaseDate: day(-3), items: [{ itemName: "27in Monitor", brand: "Dell", warrantyMonths: 36 }] });
  await apiPost(page, "/api/memos", { title: "Desk setup", body: "Monitor arm from Daraz" });
  await goto(page, "/");
  if (info.project.name === "iphone-webkit") {
    await page.getByRole("button", { name: "Search" }).filter({ visible: true }).first().click();
  } else {
    await page.keyboard.press("Control+k");
  }
  const box = page.getByRole("combobox", { name: "Search everything" });
  await expect(box).toBeVisible();
  await box.fill("monitor");
  const items = page.getByTestId("palette-item");
  await expect(items.first()).toContainText("27in Monitor");
  await expect(items.filter({ hasText: "Desk setup" })).toHaveCount(1);
  await box.press("Enter");
  await expect(page).toHaveURL(/\/purchases\/[0-9a-f-]{36}#item-/);
  await expect(page.getByTestId("invoice-item")).toContainText("27in Monitor");
});

test("search and notification APIs need an unlocked session", async ({ page }) => {
  await signInWithPin(page);
  await page.request.post("/api/lock", { headers: { origin: new URL(page.url()).origin } });
  for (const path of ["/api/search?q=abc", "/api/settings/notifications", "/api/push/key"]) {
    expect((await page.request.get(path)).status(), path).toBe(423);
  }
});
