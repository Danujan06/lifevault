import { devices, expect, test } from "@playwright/test";
import { lock, PIN, resetStore, signInWithPin } from "./helpers";

// Chrome's virtual authenticator stands in for Face ID (a platform authenticator that verifies the
// user). Chromium only: the DevTools protocol it needs isn't available in WebKit.
test.skip(({ browserName }) => browserName !== "chromium", "virtual authenticator is Chromium-only");
test.use({ ...devices["Pixel 7"] }); // a phone: Face ID is only offered on touch screens

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

test("Face ID: add it in Settings, then the lock screen asks for it by itself", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });

  await signInWithPin(page);
  await page.goto("/settings");
  const card = page.getByTestId("faceid-card");
  await card.getByRole("button", { name: /Turn on/ }).click();
  await card.getByLabel("Confirm with your PIN").fill(PIN);
  await card.getByRole("button", { name: "Continue" }).click();
  await card.getByTestId("faceid-confirm").click();
  await expect(card).toContainText("This device");

  // The lock screen asks for Face ID by itself (on iPhone: Apple's "Use Passkey" sheet, one tap).
  await lock(page);
  await expect(page).toHaveURL(/\/settings$/);
});

test("Face ID: if the automatic prompt is dismissed, the button asks again", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await signInWithPin(page);
  await page.goto("/settings");
  const card = page.getByTestId("faceid-card");
  await card.getByRole("button", { name: /Turn on/ }).click();
  await card.getByLabel("Confirm with your PIN").fill(PIN);
  await card.getByRole("button", { name: "Continue" }).click();
  await card.getByTestId("faceid-confirm").click();
  await expect(card).toContainText("This device");

  // Like a failed or dismissed Face ID: the automatic attempt doesn't verify, the screen stays.
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
  await lock(page);
  const faceId = page.getByTestId("faceid-unlock");
  await expect(faceId).toBeVisible();
  await expect(page.getByRole("button", { name: "Unlock with PIN" })).toBeVisible();

  await cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true });
  await faceId.click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("Face ID instead of the PIN for a number marked 'Ask for PIN'; a made-up answer is refused", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await signInWithPin(page);
  const origin = new URL(page.url()).origin;
  const { record } = await (
    await page.request.post("/api/vault", {
      headers: { origin },
      data: { record: { category: "IDENTITY", title: "Passport" }, fields: [{ label: "Passport No.", value: "N1234567", requirePin: true }] },
    })
  ).json();

  await page.goto("/settings");
  const card = page.getByTestId("faceid-card");
  await card.getByRole("button", { name: /Turn on/ }).click();
  await card.getByLabel("Confirm with your PIN").fill(PIN);
  await card.getByRole("button", { name: "Continue" }).click();
  await card.getByTestId("faceid-confirm").click();
  await expect(card).toContainText("This device");

  await page.goto(`/vault/${record.id}`);
  await page.getByRole("button", { name: "Show Passport No." }).click();
  await expect(page.getByTestId("secure-field")).toContainText("N1234567");
  await expect(page.getByRole("dialog")).toHaveCount(0); // no PIN box

  // The server only takes a real answer to its own challenge.
  const { fields } = await (await page.request.get(`/api/vault/${record.id}`)).json();
  const fake = await page.request.post(`/api/fields/${fields[0].id}/reveal`, {
    headers: { origin },
    data: { purpose: "reveal", passkey: { id: "made-up", type: "public-key", rawId: "made-up", response: {} } },
  });
  expect(fake.status()).toBe(400);
});
