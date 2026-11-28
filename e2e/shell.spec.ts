import { expect, test } from "@playwright/test";
import { ready, resetStore, signInWithPin } from "./helpers";

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

test("navigation matches the device: sidebar on desktop, bottom bar on iPhone", async ({ page, isMobile }) => {
  await signInWithPin(page);
  const sidebar = page.locator("aside[aria-label='Main navigation']");
  const bottomBar = page.locator("nav[aria-label='Main navigation']").last();
  if (isMobile) {
    await expect(bottomBar).toBeVisible();
    await expect(sidebar).toBeHidden();
    // 5 slots with the + exactly in the middle.
    const slots = bottomBar.locator(":scope > div > *");
    await expect(slots).toHaveCount(5);
    await expect(slots.nth(2).getByRole("button", { name: "Quick capture" })).toBeVisible();
    const navBox = (await bottomBar.boundingBox())!;
    const plusBox = (await bottomBar.getByRole("button", { name: "Quick capture" }).boundingBox())!;
    expect(Math.abs(plusBox.x + plusBox.width / 2 - (navBox.x + navBox.width / 2))).toBeLessThan(4);

    await expect(bottomBar.getByRole("link", { name: "To-dos" })).toBeVisible();

    // Purchases, Memos, Calendar and Settings live in the top-bar menu.
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Purchases" })).toBeVisible();
    await page.getByRole("dialog").getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);

    // Inner pages get a back button that goes one level up.
    await page.goto("/vault/new");
    await page.getByRole("link", { name: "Back to Vault" }).click();
    await expect(page).toHaveURL(/\/vault$/);
    await expect(page.getByRole("link", { name: /^Back to/ })).toHaveCount(0);
  } else {
    await expect(sidebar).toBeVisible();
    await expect(bottomBar).toBeHidden();
    await sidebar.getByRole("link", { name: "Payments" }).click();
    await expect(page).toHaveURL(/\/payments$/);
    await expect(sidebar.getByRole("link", { name: "Payments" })).toHaveAttribute("aria-current", "page");
  }
});

test("quick capture opens from the + button", async ({ page }) => {
  await signInWithPin(page);
  await ready(page);
  await page.getByRole("button", { name: "Quick capture" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("dialog", { name: "Quick capture" })).toBeVisible();
});

test("iPhone layout leaves room for the bottom bar and has no horizontal scroll", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone-only check");
  await signInWithPin(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const box = await page.getByRole("heading", { level: 1 }).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(12); // content isn't glued to the screen edge
});

test("form fields are at least 16px on touch screens (no Safari zoom)", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone-only check");
  await page.goto("/login");
  await page.getByRole("button", { name: /dev sign-in/i }).click();
  const size = await page.getByLabel(/new pin/i).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(16);
});
