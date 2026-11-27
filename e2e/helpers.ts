import { expect, type Page, type APIRequestContext } from "@playwright/test";

export const PIN = "4826";

export async function resetStore(request: APIRequestContext, baseURL: string) {
  const res = await request.post("/api/dev/reset", { headers: { origin: baseURL } });
  expect(res.ok()).toBeTruthy();
}

/** Waits until React has hydrated the page, so clicks reach their handlers. */
export async function ready(page: Page) {
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

export async function goto(page: Page, url: string) {
  await page.goto(url);
  await ready(page);
}

export async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: /dev sign-in/i }).click();
}

/** Signs in and sets the PIN; ends on the dashboard. */
export async function signInWithPin(page: Page) {
  await signIn(page);
  await expect(page).toHaveURL(/\/setup-pin$/);
  await page.getByLabel(/new pin/i).fill(PIN);
  await page.getByLabel(/repeat pin/i).fill(PIN);
  await page.getByRole("button", { name: /save pin/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Good (morning|afternoon|evening)/);
  await ready(page);
}

export async function lock(page: Page) {
  await ready(page);
  await page.getByRole("button", { name: "Lock now" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/lock/);
}

/** The app's own alert (Next.js also renders an empty role="alert" route announcer). */
export function alert(page: Page) {
  return page.getByRole("alert").filter({ hasText: /\S/ });
}
