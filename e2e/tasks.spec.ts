import { expect, test } from "@playwright/test";
import { goto, resetStore, signInWithPin } from "./helpers";

test.beforeEach(async ({ request, baseURL }) => {
  await resetStore(request, baseURL!);
});

function day(n = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

test("add a repeating to-do from a calendar day; it shows on Home and keeps going after Done", async ({ page }) => {
  await signInWithPin(page);
  const when = day(2);
  await goto(page, "/calendar");
  if (when.slice(0, 7) !== day(0).slice(0, 7)) await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("gridcell", { name: new RegExp(`^${dmy(when)}`) }).click();
  await page.getByRole("button", { name: "Add to-do" }).click();

  const form = page.getByTestId("task-form");
  await expect(form.getByLabel(/^Date/)).toHaveValue(when); // the tapped day
  await form.getByLabel(/^What/).fill("Pay school fees");
  await form.getByLabel("Repeat").selectOption("MONTHLY");
  await form.getByText("1 day before").click();
  await form.getByRole("button", { name: "Add to-do" }).click();
  await expect(page.getByText("To-do added")).toBeVisible();
  await expect(page.getByTestId("due-row").filter({ hasText: "Pay school fees" })).toContainText("In 2 days");

  await goto(page, "/");
  const row = page.getByTestId("due-row").filter({ hasText: "Pay school fees" });
  await expect(row).toContainText("In 2 days");
  await row.getByRole("link").click();
  await expect(page.getByTestId("task-context")).toContainText("Every month");
  await goto(page, "/");
  await row.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Marked done")).toBeVisible();
  await expect(row).toHaveCount(0);

  await goto(page, "/todos");
  const t = page.getByTestId("task-row").filter({ hasText: "Pay school fees" });
  await expect(t).toContainText(`Every month from ${dmy(when)}`);
  await expect(t).not.toContainText("In 2 days"); // the next one is a month later
});

test("one-off to-do from Quick Capture, edited and deleted on the To-dos page", async ({ page }) => {
  await signInWithPin(page);
  await page.getByRole("button", { name: "Quick capture" }).filter({ visible: true }).first().click();
  await page.getByRole("dialog").getByRole("link", { name: /To-do/ }).click();
  const form = page.getByTestId("task-form");
  await form.getByLabel(/^What/).fill("Call the plumber");
  await form.getByLabel(/^Date/).fill(day(0));
  await form.getByRole("button", { name: "Add to-do" }).click();
  const t = page.getByTestId("task-row").filter({ hasText: "Call the plumber" });
  await expect(t).toContainText("Due today");

  await t.getByRole("button", { name: "More actions for Call the plumber" }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByTestId("task-form").getByLabel(/^What/).fill("Call the plumber (kitchen)");
  await page.getByTestId("task-form").getByRole("button", { name: "Save changes" }).click();
  const edited = page.getByTestId("task-row").filter({ hasText: "Call the plumber (kitchen)" });
  await expect(edited).toBeVisible();

  await edited.getByRole("button", { name: "Done" }).click();
  await expect(edited).toContainText("Done");
  page.once("dialog", (d) => d.accept());
  await edited.getByRole("button", { name: /^Delete/ }).click();
  await expect(page.getByTestId("task-row")).toHaveCount(0);
});

test("files can be stored readable: served as-is, marked as readable", async ({ page }) => {
  await signInWithPin(page);
  const origin = new URL(page.url()).origin;
  const res = await page.request.post("/api/vault", { headers: { origin }, data: { record: { category: "OTHER", title: "Doc" }, fields: [] } });
  const { record } = await res.json();
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  const up = await page.request.post("/api/attachments", {
    headers: { origin },
    multipart: { ownerType: "vault_record", ownerId: record.id, encrypt: "false", file: { name: "policy.pdf", mimeType: "application/pdf", buffer: pdf } },
  });
  expect(up.status()).toBe(201);
  const { attachment } = await up.json();
  expect(attachment).toMatchObject({ encrypted: false, filename: "policy.pdf" });
  const got = await page.request.get(`/api/attachments/${attachment.id}`);
  expect(Buffer.from(await got.body()).equals(pdf)).toBe(true);

  const enc = await page.request.post("/api/attachments", {
    headers: { origin },
    multipart: { ownerType: "vault_record", ownerId: record.id, file: { name: "x.pdf", mimeType: "application/pdf", buffer: pdf } },
  });
  expect((await enc.json()).attachment.encrypted).toBe(true); // no choice sent = encrypted
});

test("the to-do API needs an unlocked session", async ({ page }) => {
  await signInWithPin(page);
  await page.request.post("/api/lock", { headers: { origin: new URL(page.url()).origin } });
  expect((await page.request.get("/api/tasks")).status()).toBe(423);
});

test("To-dos has Home's actions: Done can be undone, Skip and Snooze are in the menu, and Home agrees", async ({ page }) => {
  await signInWithPin(page);
  const origin = new URL(page.url()).origin;
  const res = await page.request.post("/api/tasks", { headers: { origin }, data: { title: "Study session", startDate: day(0), repeat: "DAILY" } });
  expect(res.ok(), await res.text()).toBeTruthy();

  await goto(page, "/todos");
  const t = page.getByTestId("task-row").filter({ hasText: "Study session" });
  await expect(t).toContainText("Due today");
  await t.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Done; next one scheduled")).toBeVisible();
  await expect(t).not.toContainText("Due today");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(t).toContainText("Due today");

  await goto(page, "/");
  await expect(page.getByTestId("today-list").getByTestId("due-row").filter({ hasText: "Study session" })).toContainText("Due today");

  await goto(page, "/todos");
  await t.getByRole("button", { name: "More actions for Study session" }).click();
  await page.getByRole("button", { name: "Skip this one" }).click();
  await expect(page.getByText("Skipped")).toBeVisible();
  await expect(t).not.toContainText("Due today");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(t).toContainText("Due today");

  await t.getByRole("button", { name: "More actions for Study session" }).click();
  await page.getByRole("button", { name: "Snooze until tomorrow" }).click();
  await expect(t).toContainText("Snoozed until");
});

test("a finished one-off can be reopened from the To-dos list", async ({ page }) => {
  await signInWithPin(page);
  const origin = new URL(page.url()).origin;
  await page.request.post("/api/tasks", { headers: { origin }, data: { title: "Renew licence", startDate: day(0) } });
  await goto(page, "/todos");
  const t = page.getByTestId("task-row").filter({ hasText: "Renew licence" });
  await t.getByRole("button", { name: "Done" }).click();
  await expect(t.getByRole("button", { name: "Undo Renew licence" })).toBeVisible();
  await t.getByRole("button", { name: "Undo Renew licence" }).click();
  await expect(t).toContainText("Due today");
});
