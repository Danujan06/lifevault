import { beforeEach, describe, expect, it } from "vitest";
import { urgencyOf } from "@/lib/payment-meta";
import { obligationInput, type ObligationInput } from "@/server/payments/model";
import { createPaymentsService } from "@/server/payments/service";
import { materialise, planChanges } from "@/server/reminders/materialise";
import { MemoryStore } from "@/server/store/memory-store";

const TODAY = "2026-11-28";
const input = (over: Partial<ObligationInput> = {}): ObligationInput =>
  obligationInput.parse({ type: "UTILITY", title: "Electricity", amount: "4500", startDate: "2026-12-05", ...over });

let store: MemoryStore;
const svc = (today = TODAY) => createPaymentsService({ store, today });
const open = async (id: string) => (await svc().getObligation(id)).upcoming;

beforeEach(async () => {
  store = new MemoryStore();
  await store.ensureSchema();
});

describe("obligations on the timeline", () => {
  it("creates monthly items 13 months ahead from the first due date", async () => {
    const o = await svc().createObligation(input());
    const items = (await store.list("due_items")).filter((d) => d.source_id === o.id);
    expect(items[0]).toMatchObject({ due_date: "2026-12-05", cycle_key: "2026-12", kind: "PAY", status: "OPEN", expected_amount: "4500" });
    expect(items.at(-1)!.due_date <= "2027-12-28").toBe(true);
    expect(items).toHaveLength(13);
    expect(o.next?.dueDate).toBe("2026-12-05");
  });

  it("numbers installments after the ones already paid, and stops at the total", async () => {
    const o = await svc().createObligation(input({ type: "LOAN", title: "Car loan", totalInstallments: 12, installmentsPaidBefore: 4 }));
    const up = await open(o.id);
    expect(up.map((d) => d.title)).toEqual(Array.from({ length: 8 }, (_, i) => `Car loan · ${i + 5} of 12`));
    expect(o.paidCount).toBe(4);
  });

  it("marking paid records the payment and moves 'next' on; undo reverses it", async () => {
    const o = await svc().createObligation(input());
    const first = o.next!;
    const p = await svc("2026-12-03").pay(first.id, { paidOn: "2026-12-03", amount: "4620.50", note: "", acknowledgeWarnings: false });
    expect(p).toMatchObject({ amount: "4620.50", obligationId: o.id, currency: "LKR" });
    const after = await svc().getObligation(o.id);
    expect(after.obligation.next?.dueDate).toBe("2027-01-05");
    expect(after.history[0]).toMatchObject({ id: first.id, status: "DONE" });
    expect(after.payments).toHaveLength(1);
    expect(after.obligation.paidTotal).toBe(4620.5);

    await svc().reopen(first.id);
    const undone = await svc().getObligation(o.id);
    expect(undone.obligation.next?.id).toBe(first.id);
    expect(undone.payments).toHaveLength(0);
  });

  it("editing keeps paid history and updates open items in place (same rows)", async () => {
    const o = await svc().createObligation(input());
    const [first, second] = await open(o.id);
    await svc("2026-12-05").pay(first.id, { paidOn: "2026-12-05", amount: "4500", note: "", acknowledgeWarnings: false });
    await svc().updateObligation(o.id, input({ amount: "5000", startDate: "2026-12-10" }));
    const done = await store.get("due_items", first.id);
    expect(done).toMatchObject({ status: "DONE", due_date: "2026-12-05", expected_amount: "4500" });
    const moved = await store.get("due_items", second.id);
    expect(moved).toMatchObject({ status: "OPEN", due_date: "2027-01-10", expected_amount: "5000" });
  });

  it("pausing cancels open items; resuming brings the same items back", async () => {
    const o = await svc().createObligation(input());
    const before = (await open(o.id)).map((d) => d.id);
    await svc().updateObligation(o.id, input({ status: "PAUSED" }));
    expect(await open(o.id)).toEqual([]);
    await svc().updateObligation(o.id, input({ status: "ACTIVE" }));
    expect((await open(o.id)).map((d) => d.id)).toEqual(before);
  });

  it("refuses a payment dated in the future or for nothing", async () => {
    const o = await svc().createObligation(input());
    const [first] = await open(o.id);
    const pay = (paidOn: string, amount: string) => svc().pay(first.id, { paidOn, amount, note: "", acknowledgeWarnings: false });
    await expect(pay("2026-11-29", "4500")).rejects.toThrow(/future/);
    await expect(pay(TODAY, "0")).rejects.toThrow(/amount/);
    await expect(pay(TODAY, "0.00")).rejects.toThrow(/amount/);
    await expect(pay(TODAY, "0.01")).resolves.toMatchObject({ amount: "0.01" });
  });

  it("deleting cancels open items but keeps payments", async () => {
    const o = await svc().createObligation(input());
    const [first] = await open(o.id);
    await svc("2026-12-05").pay(first.id, { paidOn: "2026-12-05", amount: "4500", note: "", acknowledgeWarnings: false });
    await svc().deleteObligation(o.id);
    const items = (await store.list("due_items")).filter((d) => d.source_id === o.id);
    expect(items.filter((d) => d.status === "OPEN")).toEqual([]);
    expect(items.find((d) => d.id === first.id)?.status).toBe("DONE");
    expect(await store.list("payments")).toHaveLength(1);
  });

  it("credit cards get a statement and a payment per cycle; auto-debit becomes 'confirm'", async () => {
    const o = await svc().createObligation(
      input({ type: "CREDIT_CARD", title: "HNB Visa", amount: "", cardLast4: "1234", statementDay: 20, dueRule: { type: "FIXED_DAY", day: 10 }, autoDebit: true }),
    );
    const items = (await store.list("due_items")).filter((d) => d.source_id === o.id).sort((a, b) => a.due_date.localeCompare(b.due_date));
    expect(items.slice(0, 3).map((d) => [d.kind, d.due_date, d.title])).toEqual([
      ["CONFIRM_DEBIT", "2026-12-10", "HNB Visa ••1234 payment"],
      ["STATEMENT", "2026-12-20", "HNB Visa ••1234 statement"],
      ["CONFIRM_DEBIT", "2027-01-10", "HNB Visa ••1234 payment"],
    ]);
    expect(items.every((d) => d.low_urgency === "true")).toBe(true);
  });

  it("rejects card numbers in notes unless confirmed, and requires card details", () => {
    expect(() => input({ type: "CREDIT_CARD", amount: "" })).toThrow(/statement day/);
    expect(() => input({ amount: "" })).toThrow(/Enter the amount/);
    expect(() => input({ amount: "12,000" })).toThrow(/number like/);
    expect(() => input({ endDate: "2026-01-01" })).toThrow(/End date/);
    expect(() => input({ totalInstallments: 3, installmentsPaidBefore: 3 })).toThrow(/less than the total/);
    return expect(svc().createObligation(input({ notes: "card 4111 1111 1111 1111" }))).rejects.toThrow(/confirm/);
  });
});

describe("attention list and snooze", () => {
  it("shows overdue and next-14-day items, hides snoozed ones until their date", async () => {
    const o = await svc().createObligation(input({ startDate: "2026-11-20" })); // first one already overdue
    await svc().createObligation(input({ title: "Far away", startDate: "2027-03-01" }));
    const list = await svc().attention();
    expect(list.map((d) => [d.title, d.dueDate, d.urgency])).toEqual([["Electricity", "2026-11-20", "overdue"]]);

    await svc().snooze(list[0].id, "2026-12-01");
    expect(await svc().attention()).toEqual([]);
    const later = await svc("2026-12-01").attention();
    expect(later[0]).toMatchObject({ sourceId: o.id, daysLeft: -11, snoozed: false });
    await expect(svc().snooze(list[0].id, TODAY)).rejects.toThrow(/future/);
  });

  it("urgency bands, with auto-debit one band lower", () => {
    expect([-1, 0, 3, 4, 7, 8].map((d) => urgencyOf(d, false))).toEqual(["overdue", "soon3", "soon3", "soon7", "soon7", "later"]);
    expect([-1, 2, 5].map((d) => urgencyOf(d, true))).toEqual(["overdue", "soon7", "later"]);
  });
});

describe("document expiries", () => {
  it("adds an expiry item, and a renewal replaces the open one", async () => {
    const [rec] = await store.insert("vault_records", [{ category: "IDENTITY", title: "Passport", expiry_date: "2026-12-10" }]);
    await materialise(store, TODAY, { sourceType: "VAULT_EXPIRY", sourceId: rec.id });
    let items = (await store.list("due_items")).filter((d) => d.source_id === rec.id);
    expect(items).toMatchObject([{ kind: "EXPIRY", title: "Passport expires", due_date: "2026-12-10", status: "OPEN" }]);

    await store.update("vault_records", rec.id, { expiry_date: "2036-12-10" });
    await materialise(store, TODAY, { sourceType: "VAULT_EXPIRY", sourceId: rec.id });
    items = (await store.list("due_items")).filter((d) => d.source_id === rec.id);
    expect(items.map((d) => [d.due_date, d.status])).toEqual([
      ["2026-12-10", "CANCELLED"],
      ["2036-12-10", "OPEN"],
    ]);
  });
});

describe("planChanges", () => {
  it("cancels duplicate open rows for the same key", () => {
    const row = (id: string, status: string) => ({
      id,
      created_at: "",
      updated_at: "",
      deleted_at: "",
      source_type: "OBLIGATION",
      source_id: "o1",
      kind: "PAY",
      cycle_key: "2026-12",
      title: "X",
      due_date: "2026-12-05",
      seq_no: "",
      expected_amount: "1",
      currency: "LKR",
      low_urgency: "false",
      status,
    });
    const spec = { sourceType: "OBLIGATION" as const, sourceId: "o1", kind: "PAY" as const, cycleKey: "2026-12", title: "X", dueDate: "2026-12-05", seqNo: null, expectedAmount: "1", currency: "LKR", lowUrgency: false };
    const plan = planChanges([spec], [row("a", "OPEN"), row("b", "DONE")]);
    expect(plan.inserts).toEqual([]);
    expect(plan.updates).toEqual([{ id: "a", patch: { status: "CANCELLED" } }]);
  });
});

describe("paying twice at the same moment", () => {
  it("saves one payment; the second request gets a conflict", async () => {
    const o = await svc().createObligation(input());
    const id = o.next!.id;
    const pay = () => svc("2026-12-05").pay(id, { paidOn: "2026-12-05", amount: "4500", note: "", acknowledgeWarnings: false });
    const results = await Promise.allSettled([pay(), pay()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { name: expect.stringMatching(/Conflict|Validation/) } });
    expect((await store.list("payments")).filter((p) => p.due_item_id === id)).toHaveLength(1);
  });

  it("opens the item again if saving the payment fails", async () => {
    const o = await svc().createObligation(input());
    const id = o.next!.id;
    await svc().snooze(id, "2026-12-01");
    const insert = store.insert.bind(store);
    store.insert = async (table, rows) => {
      if (table === "payments") throw new Error("Sheets is down");
      return insert(table, rows);
    };
    await expect(svc("2026-12-05").pay(id, { paidOn: "2026-12-05", amount: "4500", note: "", acknowledgeWarnings: false })).rejects.toThrow("Sheets is down");
    store.insert = insert;
    expect((await store.get("due_items", id))!).toMatchObject({ status: "OPEN", snoozed_until: "2026-12-01" });
  });

  it("keeps the item paid when the payment was saved but the save reported an error", async () => {
    const o = await svc().createObligation(input());
    const id = o.next!.id;
    const insert = store.insert.bind(store);
    store.insert = async (table, rows) => {
      const created = await insert(table, rows);
      if (table === "payments") throw new Error("timeout after write");
      return created;
    };
    const p = await svc("2026-12-05").pay(id, { paidOn: "2026-12-05", amount: "4500", note: "", acknowledgeWarnings: false });
    store.insert = insert;
    expect(p.amount).toBe("4500");
    expect((await store.get("due_items", id))!.status).toBe("DONE");
    expect((await store.list("payments")).filter((x) => x.due_item_id === id)).toHaveLength(1);
  });

  it("reports the original error even if reopening the item fails too", async () => {
    const o = await svc().createObligation(input());
    const id = o.next!.id;
    const insert = store.insert.bind(store);
    const update = store.update.bind(store);
    store.insert = async (table, rows) => {
      if (table === "payments") throw new Error("payment save failed");
      return insert(table, rows);
    };
    store.update = async (table, rowId, patch, expected) => {
      if (patch.status === "OPEN") throw new Error("reopen failed");
      return update(table, rowId, patch, expected);
    };
    await expect(svc("2026-12-05").pay(id, { paidOn: "2026-12-05", amount: "4500", note: "", acknowledgeWarnings: false })).rejects.toThrow("payment save failed");
    store.insert = insert;
    store.update = update;
  });
});

