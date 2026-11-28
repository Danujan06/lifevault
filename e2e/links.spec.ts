import { expect, test } from "@playwright/test";
import { goto, resetStore, signInWithPin } from "./helpers";

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

test("save a link on a document; it opens the page in a new tab and can be removed", async ({ page }) => {
  await signInWithPin(page);
  const origin = new URL(page.url()).origin;
  const { record } = await (await page.request.post("/api/vault", { headers: { origin }, data: { record: { category: "INSURANCE", title: "Car policy" }, fields: [] } })).json();
  await goto(page, `/vault/${record.id}`);

  await page.getByRole("button", { name: "Add link" }).click();
  const form = page.getByTestId("link-form");
  await form.getByLabel("Web address").fill("javascript:alert(1)");
  await form.getByRole("button", { name: "Save link" }).click();
  await expect(form.getByText(/Enter a web address/)).toBeVisible(); // refused in the browser too
  await form.getByLabel("Web address").fill("www.example.com/policy/123");
  await form.getByLabel("Name (optional)").fill("Policy online");
  await form.getByRole("button", { name: "Save link" }).click();
  await expect(page.getByText("Link saved")).toBeVisible();

  const tile = page.getByTestId("link-tile");
  await expect(tile).toContainText("Policy online");
  await expect(tile).toContainText("example.com");
  await expect(tile).toHaveAttribute("href", "https://www.example.com/policy/123");
  await expect(tile).toHaveAttribute("target", "_blank");
  await expect(tile).toHaveAttribute("rel", /noopener/);

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove link Policy online" }).click();
  await expect(page.getByTestId("link-tile")).toHaveCount(0);
});

test("links can be added while creating a memo, and are saved with it", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/memos/new");
  await page.getByLabel("Title").fill("Gas booking");
  await page.getByRole("button", { name: "Add link" }).click();
  const form = page.getByTestId("link-form");
  await form.getByLabel("Web address").fill("https://litrogas.com/order");
  await form.getByRole("button", { name: "Save link" }).click();
  await expect(page.getByTestId("pending-links")).toContainText("litrogas.com");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/memos\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("link-tile")).toHaveAttribute("href", "https://litrogas.com/order");
});

test("the link API refuses non-web addresses and locked sessions", async ({ page }) => {
  await signInWithPin(page);
  const origin = new URL(page.url()).origin;
  const { record } = await (await page.request.post("/api/vault", { headers: { origin }, data: { record: { category: "OTHER", title: "X" }, fields: [] } })).json();
  for (const url of ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd", "https://u:p@example.com"]) {
    const res = await page.request.post("/api/attachments/link", { headers: { origin }, data: { ownerType: "vault_record", ownerId: record.id, url } });
    expect(res.status(), url).toBe(400);
  }
  await page.request.post("/api/lock", { headers: { origin } });
  const locked = await page.request.post("/api/attachments/link", { headers: { origin }, data: { ownerType: "vault_record", ownerId: record.id, url: "https://x.com" } });
  expect(locked.status()).toBe(423);
});
