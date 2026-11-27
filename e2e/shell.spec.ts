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
    await bottomBar.getByRole("link", { name: "More" }).click();
    await expect(page).toHaveURL(/\/more$/);
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(bottomBar.getByRole("link", { name: "More" })).toHaveAttribute("aria-current", "page");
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
