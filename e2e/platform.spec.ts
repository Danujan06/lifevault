import { expect, test } from "@playwright/test";

test("PWA manifest and service worker are served", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBeTruthy();
  const m = await manifest.json();
  expect(m).toMatchObject({ name: "LifeVault", display: "standalone", start_url: "/" });
  expect(m.icons.some((i: { purpose: string }) => i.purpose === "maskable")).toBeTruthy();

  const sw = await request.get("/sw.js");
  expect(sw.ok()).toBeTruthy();
  expect(sw.headers()["cache-control"]).toContain("no-cache");
  expect(await sw.text()).toContain('url.pathname.startsWith("/api/")');

  expect((await request.get("/icons/apple-touch-icon.png")).ok()).toBeTruthy();
});

test("offline page is public", async ({ page }) => {
  await page.goto("/offline");
  await expect(page.getByRole("heading", { name: /offline/i })).toBeVisible();
});

test("pages carry security headers with a per-request CSP nonce", async ({ request }) => {
  const a = await request.get("/login");
  const b = await request.get("/login");
  const csp = a.headers()["content-security-policy"];
  expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toBe(b.headers()["content-security-policy"]);
  expect(a.headers()["x-frame-options"]).toBe("DENY");
  expect(a.headers()["x-content-type-options"]).toBe("nosniff");
});

test("API: unauthenticated is 401, cross-origin writes are 403", async ({ request }) => {
  expect((await request.get("/api/me")).status()).toBe(401);
  const res = await request.post("/api/unlock", { headers: { origin: "https://evil.example" }, data: { pin: "1234" } });
  expect(res.status()).toBe(403);
  const noOrigin = await request.post("/api/unlock", { data: { pin: "1234" } });
  expect(noOrigin.status()).toBe(403);
});

test("the sign-in page doesn't offer Google when it isn't configured", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText(/not configured/i)).toBeVisible();
  await page.goto("/api/auth/google");
  await expect(page).toHaveURL(/error=not_configured/);
});
