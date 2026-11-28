import { expect, test, type Page } from "@playwright/test";
import { alert, goto, PIN, resetStore, signInWithPin } from "./helpers";

// 2x2 red PNG with a tEXt chunk, as a stand-in for a phone photo.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP4z8DAwMDAxMDAwAAAHgQBBgDYjkMAAAAASUVORK5CYII=",
  "base64",
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

const COMMON = ["NIC No.", "Passport No.", "Licence No.", "TIN", "Policy No."];

/** Picks a common label, or "Custom label…" and types it. */
async function pickLabel(page: Page, name: string, label: string) {
  const select = page.getByRole("combobox", { name, exact: true });
  if (COMMON.includes(label)) return select.selectOption(label);
  await select.selectOption({ label: "Custom label…" });
  await page.getByLabel(`${name}, custom`).fill(label);
}

async function createRecord(page: Page, opts: { title: string; label?: string; value?: string; pinned?: boolean; notes?: string }) {
  await goto(page, "/vault/new");
  await page.getByLabel("Title").fill(opts.title);
  await page.getByLabel("Issuer / provider").fill("IRD");
  if (opts.notes) await page.getByLabel("Notes", { exact: true }).fill(opts.notes);
  if (opts.label) {
    await pickLabel(page, "Field 1 label", opts.label);
    await page.getByLabel("Field 1 value").fill(opts.value ?? "");
    if (opts.pinned) await page.getByText("Pin to Home").first().click();
  }
  await page.getByRole("button", { name: "Save", exact: true }).click();
  if (!opts.notes?.match(/\d{4} \d{4} \d{4} \d{4}/)) await expect(page).toHaveURL(/\/vault\/[0-9a-f-]{36}$/);
}

test("add a document with a secure number: masked, revealable, pinned to Home", async ({ page }) => {
  await signInWithPin(page);
  await createRecord(page, { title: "Income tax", label: "TIN", value: "123456789", pinned: true });

  await expect(page).toHaveURL(/\/vault\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Income tax" })).toBeVisible();
  const field = page.getByTestId("secure-field");
  await expect(field).toContainText("•••• 6789");
  await expect(field).not.toContainText("123456789");

  await page.getByRole("button", { name: "Show TIN" }).click();
  await expect(field).toContainText("123456789");
  await expect(field).toContainText(/Hides in \d+s/);
  await page.getByRole("button", { name: "Hide TIN" }).click();
  await expect(field).not.toContainText("123456789");

  await goto(page, "/");
  const chip = page.getByTestId("pinned-chip");
  await expect(chip).toContainText("Income tax · TIN");
  await expect(chip).toContainText("•••• 6789");

  await goto(page, "/vault");
  await expect(page.getByTestId("vault-card")).toContainText("Income tax");
  await page.getByLabel("Search the vault").fill("nothing-like-this");
  await expect(page.getByText("Nothing matches.")).toBeVisible();
});

test("copying a pinned number puts it on the clipboard", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "clipboard permissions can only be granted in Chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signInWithPin(page);
  await createRecord(page, { title: "NIC", label: "NIC No.", value: "199912345678", pinned: true });
  await goto(page, "/");
  await page.getByTestId("pinned-chip").click();
  await expect(page.getByText("NIC No. copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("199912345678");
});

test("a field marked 'ask for PIN' needs the PIN every time", async ({ page }) => {
  await signInWithPin(page);
  await createRecord(page, { title: "Passport" });
  await page.getByRole("button", { name: "Add a secure number" }).click();
  await pickLabel(page, "Label", "Passport No.");
  await page.getByLabel("Value", { exact: true }).fill("N1234567");
  await page.getByText("Ask for PIN every time").click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("secure-field")).toContainText("••••••");
  await expect(page.getByTestId("secure-field")).not.toContainText("4567");

  await page.getByRole("button", { name: "Show Passport No." }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("PIN").fill("0000");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(alert(page)).toContainText("Wrong PIN. 4 tries left");
  await dialog.getByLabel("PIN").fill(PIN);
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("secure-field")).toContainText("N1234567");

  // The API refuses without the PIN.
  const id = page.url().split("/").pop();
  const detail = await (await page.request.get(`/api/vault/${id}`)).json();
  const res = await page.request.post(`/api/fields/${detail.fields[0].id}/reveal`, {
    headers: { origin: new URL(page.url()).origin },
    data: { purpose: "reveal" },
  });
  expect(res.status()).toBe(403);
  expect((await res.json()).error.code).toBe("PIN_REQUIRED");
});

test("card numbers need confirmation; CVVs are refused", async ({ page }) => {
  await signInWithPin(page);
  await createRecord(page, { title: "Bank", notes: "old card 4111 1111 1111 1111" });
  await expect(page.getByRole("alertdialog")).toContainText("Looks like a full card number (•••• 1111)");
  await page.getByRole("button", { name: "Go back and fix" }).click();
  await expect(page).toHaveURL(/\/vault\/new$/);

  await page.getByLabel("Notes", { exact: true }).fill("card ending 1111");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/vault\/[0-9a-f-]{36}$/);

  await page.getByRole("button", { name: "Add a secure number" }).click();
  await pickLabel(page, "Label", "CVV");
  await page.getByLabel("Value", { exact: true }).fill("123");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/never save CVVs/)).toBeVisible();
  await expect(page.getByTestId("secure-field")).toHaveCount(0);
});

test("attach a photo and a PDF; photos are converted to JPEG and served only when signed in", async ({ page, browser }) => {
  await signInWithPin(page);
  await createRecord(page, { title: "Vehicle registration" });
  const input = page.getByTestId("file-input");
  await input.setInputFiles([
    { name: "IMG_0001.png", mimeType: "image/png", buffer: PNG },
    { name: "cr-book.pdf", mimeType: "application/pdf", buffer: PDF },
  ]);
  // Every upload asks how to store it; this one goes in readable (a normal file in Drive).
  const choice = page.getByTestId("storage-choice");
  await expect(choice).toContainText("How should these 2 files be stored?");
  await choice.getByRole("button", { name: /Readable in Google Drive/ }).click();
  const tiles = page.getByTestId("attachment");
  await expect(tiles).toHaveCount(2);
  await expect(tiles.nth(0)).toContainText("IMG_0001.jpg");
  await expect(tiles.nth(0)).toContainText("Readable");
  await expect(tiles.nth(1)).toContainText("cr-book.pdf");

  // Files open in the in-app viewer (not a new tab), with a Close button.
  await tiles.nth(0).getByRole("button", { name: "Open IMG_0001.jpg" }).click();
  const viewer = page.getByTestId("attachment-viewer");
  await expect(viewer.getByRole("img", { name: "IMG_0001.jpg" })).toBeVisible();
  await expect(viewer.getByRole("link", { name: "Download" })).toHaveAttribute("href", /\/api\/attachments\/[0-9a-f-]+\?download=1$/);
  const href = (await viewer.getByRole("img", { name: "IMG_0001.jpg" }).getAttribute("src"))!;
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await tiles.nth(1).getByRole("button", { name: "Open cr-book.pdf" }).click();
  await expect(viewer.locator("iframe")).toHaveAttribute("src", /\/api\/attachments\//);
  await viewer.getByRole("button", { name: "Close" }).click();

  const img = await page.request.get(href);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toBe("image/jpeg");
  expect(img.headers()["cache-control"]).toContain("no-store");

  const stranger = await browser.newContext();
  expect((await stranger.request.get(new URL(href, page.url()).toString())).status()).toBe(401);
  await stranger.close();

  page.once("dialog", (d) => d.accept());
  await tiles.nth(1).getByRole("button", { name: /Delete cr-book.pdf/ }).click();
  await expect(tiles).toHaveCount(1);
});

test("uploads are checked on the server: wrong types are refused", async ({ page }) => {
  await signInWithPin(page);
  await createRecord(page, { title: "Test" });
  const id = page.url().split("/").pop()!;
  const res = await page.request.post("/api/attachments", {
    headers: { origin: new URL(page.url()).origin },
    multipart: { ownerType: "vault_record", ownerId: id, file: { name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") } },
  });
  expect(res.status()).toBe(400);
  expect((await res.json()).error.message).toMatch(/Only JPEG/);
});

test("edit and delete a record", async ({ page }) => {
  await signInWithPin(page);
  await createRecord(page, { title: "Old title" });
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Title").fill("New title");
  await page.getByLabel("Expiry date").fill("2020-01-31");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { name: "New title" })).toBeVisible();
  await expect(page.getByText("Expired 31/01/2020").first()).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/vault$/);
  await expect(page.getByText("Your vault is empty")).toBeVisible();
});

test("locked sessions can't read the vault API", async ({ page }) => {
  await signInWithPin(page);
  await page.request.post("/api/lock", { headers: { origin: new URL(page.url()).origin } });
  expect((await page.request.get("/api/vault")).status()).toBe(423);
  expect((await page.request.get("/api/pinned")).status()).toBe(423);
});

test("required fields are marked and explained when missing", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/vault/new");
  await expect(page.getByText("Required").first()).toBeVisible();
  await page.getByLabel("Field 1 value").fill("123456789"); // value without a label
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Enter a title")).toBeVisible();
  await expect(page.getByText("Choose or type a label")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveAttribute("aria-invalid", "true");
  await expect(page).toHaveURL(/\/vault\/new$/);

  await page.getByLabel("Title").fill("Income tax");
  await expect(page.getByText("Enter a title")).toHaveCount(0);
});

test("a secure number can have a custom label", async ({ page }) => {
  await signInWithPin(page);
  await createRecord(page, { title: "Medical card", label: "Blood group", value: "O+ positive" });
  await expect(page.getByTestId("secure-field")).toContainText("Blood group");
  await page.getByRole("button", { name: "Show Blood group" }).click();
  await expect(page.getByTestId("secure-field")).toContainText("O+ positive");
});

test("saving just a code: no title needed, the record is named after its label", async ({ page }) => {
  await signInWithPin(page);
  await goto(page, "/vault/new");
  await pickLabel(page, "Field 1 label", "OSA Mailer");
  await page.getByLabel("Field 1 value").fill("fckp eaky itzy zels");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/vault\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("OSA Mailer");
  await expect(page.getByTestId("secure-field")).toContainText("OSA Mailer");
});
