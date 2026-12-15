import { randomBytes } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeEach, describe, expect, it } from "vitest";
import { parseKeyring } from "@/server/crypto/aead";
import { MemoryBlobStore } from "@/server/files/blob-store";
import { DEFAULT_MCP_CATEGORIES, type McpCategories } from "@/server/mcp/categories";
import { createMcpServer, type McpCall, type McpDeps } from "@/server/mcp/server";
import { memoInput } from "@/server/memos/model";
import { createMemosService } from "@/server/memos/service";
import { obligationInput } from "@/server/payments/model";
import { createPaymentsService } from "@/server/payments/service";
import { materialise } from "@/server/reminders/materialise";
import { MemoryStore } from "@/server/store/memory-store";
import { recordInput } from "@/server/vault/model";
import { createVaultService } from "@/server/vault/service";

/**
 * The canary test: fill every secret place in LifeVault with marker text, call every connector
 * tool through a real MCP client, and fail if any marker (or any ciphertext) reaches Claude.
 * The markers are plain lowercase words on purpose, so the outgoing scanner can't hide them:
 * this checks that the tools themselves never return secrets.
 */
const TODAY = "2026-12-15";
const CANARY = {
  field: "canary secure field value",
  notes: "canary secure notes text",
  memo: "canary secure memo body",
  file: "canary attachment name.pdf",
};

/**
 * Arguments to call each tool with. A new tool must be added here, or this test fails:
 * no tool reaches Claude without going through the canary check.
 */
const SAMPLE_ARGS: Record<string, Record<string, unknown>> = {
  get_today: {},
};

let store: MemoryStore;
const ring = parseKeyring(`k1:${randomBytes(32).toString("base64")}`, "k1");

/** Everything allowed unless a test says otherwise, so the canary covers every kind of item. */
const ALL: McpCategories = { bills: true, purchases: true, todos: true, memos: true };

async function connect(minimal = false, categories: McpCategories = ALL, over: Partial<McpDeps> = {}) {
  const calls: McpCall[] = [];
  const server = createMcpServer({
    origin: "https://lv.example",
    today: TODAY,
    payments: async () => createPaymentsService({ store, today: TODAY }),
    minimal: async () => minimal,
    categories: async () => categories,
    onCall: async (c) => void calls.push(c),
    ...over,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "canary", version: "1" });
  await client.connect(clientSide);
  return { client, calls };
}

async function callAll(client: Client) {
  const { tools } = await client.listTools();
  const outputs: { tool: string; text: string }[] = [];
  for (const t of tools) {
    expect(SAMPLE_ARGS, `add sample arguments for the new tool "${t.name}" to SAMPLE_ARGS`).toHaveProperty(t.name);
    const res = await client.callTool({ name: t.name, arguments: SAMPLE_ARGS[t.name] });
    outputs.push({ tool: t.name, text: JSON.stringify(res) });
  }
  return outputs;
}

beforeEach(async () => {
  store = new MemoryStore();
  await store.ensureSchema();
  const blobs = new MemoryBlobStore();
  const vault = createVaultService({ store, blobs, ring });

  // A document expiring soon, with a secret field, secret notes and an attachment.
  const passport = await vault.createRecord(
    recordInput.parse({ category: "IDENTITY", title: "Passport", issuer: "Immigration", expiryDate: "2026-12-20", secureNotes: CANARY.notes }),
    [{ label: "Passport number", value: CANARY.field, requirePin: true, pinned: true }],
  );
  await vault.addAttachment({ ownerType: "vault_record", ownerId: passport.id, kind: "DOCUMENT", filename: CANARY.file, bytes: Buffer.from("%PDF-1.4\n%%EOF\n") });

  // A memo due soon with a secure body, a bill and a to-do.
  await createMemosService({ store, blobs, ring, today: TODAY }).createMemo(
    memoInput.parse({ title: "Locker", body: "at the bank", secureBody: CANARY.memo, remindOn: "2026-12-16" }),
  );
  await createPaymentsService({ store, today: TODAY }).createObligation(
    obligationInput.parse({ type: "UTILITY", title: "Electricity", amount: "4500", startDate: "2026-12-18" }),
  );
  await materialise(store, TODAY);
});

describe("Claude connector never returns secrets", () => {
  it("the seeded secrets really are in the store (encrypted), so the test means something", async () => {
    expect((await store.list("secure_fields"))[0].value).toMatch(/^enc:v1:/);
    expect((await store.list("memos"))[0].secure_body).toMatch(/^enc:v1:/);
    expect((await store.list("attachments"))[0].filename).toMatch(/^enc:v1:/);
  });

  for (const minimal of [false, true]) {
    it(`no tool output holds a canary or ciphertext (minimal=${minimal})`, async () => {
      const { client, calls } = await connect(minimal);
      const outputs = await callAll(client);
      expect(outputs.length).toBeGreaterThan(0);

      const all = outputs.map((o) => o.text).join("\n");
      // The seeded items come through by title, except the vault document, which never does.
      expect(all).not.toContain("Passport");
      expect(all).not.toContain("Immigration");
      expect(all).toContain("Locker");
      expect(all).toContain("Electricity");

      for (const { tool, text } of outputs) {
        for (const secret of Object.values(CANARY)) expect(text, `${tool} leaked "${secret}"`).not.toContain(secret);
        expect(text, `${tool} leaked ciphertext`).not.toMatch(/enc:v\d+:/);
        if (minimal) expect(text, `${tool} leaked an amount in minimal mode`).not.toContain("4500");
      }
      // Kept out by the tools themselves, not rescued by the scanner.
      expect(calls.every((c) => c.redactions === 0)).toBe(true);
      expect(calls.map((c) => c.tool)).toEqual(outputs.map((o) => o.tool));
    });
  }

  it("a card number typed into a plain title is masked on the way out and counted", async () => {
    await createPaymentsService({ store, today: TODAY }).createObligation(
      obligationInput.parse({ type: "CUSTOM", title: "Card 4111 1111 1111 1111", amount: "100", startDate: "2026-12-17", acknowledgeWarnings: true }),
    );
    const { client, calls } = await connect();
    const [out] = await callAll(client);
    expect(out.text).not.toContain("4111 1111 1111 1111");
    expect(out.text).toContain("•••• 1111");
    expect(calls[0].redactions).toBeGreaterThan(0);
  });

  it("hides the kinds of items the user switched off; memos show by default; the vault never", async () => {
    const { client } = await connect(false, DEFAULT_MCP_CATEGORIES);
    const [out] = await callAll(client);
    expect(out.text).toContain("Electricity");
    expect(out.text).toContain("Locker");
    expect(out.text).not.toContain("Passport");

    const { client: c2 } = await connect(false, { ...DEFAULT_MCP_CATEGORIES, bills: false, memos: false });
    const [out2] = await callAll(c2);
    expect(out2.text).not.toContain("Electricity");
    expect(out2.text).not.toContain("Locker");
  });

  it("even a stored setting that tries to switch the vault on shares nothing from it", async () => {
    const { client } = await connect(false, { ...ALL, documents: true } as McpCategories);
    const [out] = await callAll(client);
    expect(out.text).not.toContain("Passport");
  });

  it("a failing tool gives Claude a generic message, never the error's text", async () => {
    const { client, calls } = await connect(false, ALL, {
      payments: async () => {
        throw new Error(`Sheets error for spreadsheet 1AbCdEf row: ${CANARY.field}`);
      },
    });
    const res = await client.callTool({ name: "get_today", arguments: {} });
    const text = JSON.stringify(res);
    expect(res.isError).toBe(true);
    expect(text).toMatch(/couldn't answer right now \(ref [0-9a-f]{8}\)/);
    expect(text).not.toContain("spreadsheet");
    expect(text).not.toContain(CANARY.field);
    expect(calls).toEqual([{ tool: "get_today", count: 0, redactions: 0, failed: true }]);
  });

  it("a failure while recording the call never reaches Claude", async () => {
    const { client } = await connect(false, ALL, {
      onCall: async () => {
        throw new Error("Sheets quota exceeded for spreadsheet 1AbCdEf");
      },
    });
    const res = await client.callTool({ name: "get_today", arguments: {} });
    const text = JSON.stringify(res);
    expect(res.isError).toBeFalsy();
    expect(text).toContain("Electricity");
    expect(text).not.toContain("spreadsheet");
  });
});
