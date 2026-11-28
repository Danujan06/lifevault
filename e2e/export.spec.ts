import { expect, test } from "@playwright/test";
import { PIN, resetStore, signInWithPin } from "./helpers";

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

test("export needs the PIN, and includes secrets only when asked", async ({ page }) => {
  await signInWithPin(page);
  const origin = new URL(page.url()).origin;
  const post = (url: string, data: unknown) => page.request.post(url, { headers: { origin }, data });

  await post("/api/vault", { record: { category: "IDENTITY", title: "Passport" }, fields: [{ label: "Number", value: "N1234567" }] });

  const wrong = await post("/api/export", { pin: "0000" });
  expect(wrong.status()).toBe(400);
  expect((await wrong.json()).error.code).toBe("WRONG_PIN");

  const plain = await (await post("/api/export", { pin: PIN })).json();
  expect(plain.includesSecrets).toBe(false);
  expect(plain.vault[0]).toMatchObject({ title: "Passport" });
  expect(plain.vault[0].fields[0].value).toBeUndefined();
  expect(JSON.stringify(plain)).not.toContain("N1234567");

  const full = await (await post("/api/export", { pin: PIN, includeSecrets: true })).json();
  expect(full.vault[0].fields[0]).toMatchObject({ label: "Number", value: "N1234567" });

  // The Settings card is there and asks for the PIN before anything downloads.
  await page.goto("/settings");
  const card = page.getByTestId("export-card");
  await card.getByRole("button", { name: "Export…" }).click();
  await expect(card.getByLabel("Confirm with your PIN")).toBeVisible();
});
