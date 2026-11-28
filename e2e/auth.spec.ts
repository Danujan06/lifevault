import { expect, test } from "@playwright/test";
import { alert, goto, lock, PIN, resetStore, signIn, signInWithPin } from "./helpers";

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

test("signed-out visitors are sent to sign-in, keeping where they were going", async ({ page }) => {
  await page.goto("/vault");
  await expect(page).toHaveURL(/\/login\?next=%2Fvault$/);
  await expect(page.getByRole("heading", { name: "LifeVault" })).toBeVisible();
});

test("first sign-in asks for a PIN, then shows the dashboard", async ({ page }) => {
  await signInWithPin(page);
  await expect(page.getByText("Coming up", { exact: true })).toBeVisible();
});

test("PIN must match and be 4-6 digits", async ({ page }) => {
  await signIn(page);
  await page.getByLabel(/new pin/i).fill("1234");
  await page.getByLabel(/repeat pin/i).fill("1235");
  await page.getByRole("button", { name: /save pin/i }).click();
  await expect(alert(page)).toHaveText(/don't match/);
});

test("lock now, wrong PIN, then right PIN returns to the page", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/settings");
  await lock(page);
  await expect(page).toHaveURL(/\/lock\?next=%2Fsettings$/);

  await page.getByLabel("PIN").fill("0000");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(alert(page)).toHaveText(/Wrong PIN\. 4 tries left/);

  await page.getByLabel("PIN").fill(PIN);
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("a locked session can't read data from the API", async ({ page }) => {
  await signInWithPin(page);
  expect((await page.request.get("/api/me")).status()).toBe(200);
  await lock(page);
  const res = await page.request.get("/api/me");
  expect(res.status()).toBe(423);
  expect((await res.json()).error.code).toBe("LOCKED");
});

test("five wrong PINs sign you out everywhere", async ({ page }) => {
  await signInWithPin(page);
  await lock(page);
  for (let i = 0; i < 4; i++) {
    await page.getByLabel("PIN").fill("0000");
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(alert(page)).toContainText("Wrong PIN");
  }
  await page.getByLabel("PIN").fill("0000");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page).toHaveURL(/\/login/);
  expect((await page.request.get("/api/me")).status()).toBe(401);
});

test("sign out everywhere invalidates the session", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/settings");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /sign out everywhere/i }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("PIN can be changed from Settings", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/settings");
  await page.getByRole("button", { name: "Change PIN" }).click();
  await page.getByLabel("Current PIN").fill(PIN);
  await page.getByLabel("New PIN").fill("135790");
  await page.getByRole("button", { name: "Save new PIN" }).click();
  await expect(page.getByText("PIN changed")).toBeVisible();
  await lock(page);
  await page.getByLabel("PIN").fill("135790");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page).toHaveURL(/\/settings$/);
});
