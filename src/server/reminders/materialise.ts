import type { RawRow, Store, StoredRow } from "@/server/store/types";
import { obligationSpecs, vaultExpirySpecs, type DueSpec } from "./specs";

const keyOf = (r: RawRow) => `${r.source_type}|${r.source_id}|${r.kind}|${r.cycle_key}`;
const specKey = (s: DueSpec) => `${s.sourceType}|${s.sourceId}|${s.kind}|${s.cycleKey}`;

function specRow(s: DueSpec): RawRow {
  return {
    source_type: s.sourceType,
    source_id: s.sourceId,
    kind: s.kind,
    cycle_key: s.cycleKey,
    title: s.title,
    due_date: s.dueDate,
    seq_no: s.seqNo === null ? "" : String(s.seqNo),
    expected_amount: s.expectedAmount,
    currency: s.currency,
    low_urgency: String(s.lowUrgency),
  };
}

const TRACKED = ["title", "due_date", "seq_no", "expected_amount", "currency", "low_urgency"] as const;

export interface Plan {
  inserts: RawRow[];
  updates: { id: string; patch: RawRow }[];
}

/**
 * Pure diff between what the sources want (`specs`) and what exists (`existing`, all due items
 * of those same sources). Rules:
 *  - new spec                        -> insert as OPEN
 *  - OPEN/CANCELLED item still wanted -> update changed fields (CANCELLED comes back as OPEN)
 *  - OPEN item no longer wanted      -> CANCELLED
 *  - DONE / SKIPPED items            -> never touched (that's history)
 *  - duplicate rows for one key      -> extras CANCELLED
 */
export function planChanges(specs: DueSpec[], existing: StoredRow[]): Plan {
  const plan: Plan = { inserts: [], updates: [] };
  const byKey = new Map<string, StoredRow>();
  for (const row of existing) {
    const k = keyOf(row);
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, row);
      continue;
    }
    // Keep the resolved one (or the first); cancel the extra if it's open.
    const keep = prev.status === "DONE" || prev.status === "SKIPPED" ? prev : row.status === "DONE" || row.status === "SKIPPED" ? row : prev;
    const drop = keep === prev ? row : prev;
    byKey.set(k, keep);
    if (drop.status === "OPEN") plan.updates.push({ id: drop.id, patch: { status: "CANCELLED" } });
  }

  const wanted = new Set<string>();
  for (const s of specs) {
    const k = specKey(s);
    if (wanted.has(k)) continue;
    wanted.add(k);
    const row = byKey.get(k);
    const desired = specRow(s);
    if (!row) {
      plan.inserts.push({ ...desired, status: "OPEN", snoozed_until: "", resolved_at: "" });
      continue;
    }
    if (row.status === "DONE" || row.status === "SKIPPED") continue;
    const patch: RawRow = {};
    for (const f of TRACKED) if ((row[f] ?? "") !== desired[f]) patch[f] = desired[f];
    if (row.status === "CANCELLED") patch.status = "OPEN";
    if (Object.keys(patch).length) plan.updates.push({ id: row.id, patch });
  }

  for (const [k, row] of byKey) {
    if (!wanted.has(k) && row.status === "OPEN") plan.updates.push({ id: row.id, patch: { status: "CANCELLED" } });
  }
  return plan;
}

export async function applyPlan(store: Store, plan: Plan): Promise<void> {
  if (plan.inserts.length) await store.insert("due_items", plan.inserts);
  for (const u of plan.updates) await store.update("due_items", u.id, u.patch);
}

/**
 * Brings due_items in line with every obligation and every vault record that has an expiry date.
 * `only` limits the work to one source after an edit.
 */
export async function materialise(store: Store, today: string, only?: { sourceType: "OBLIGATION" | "VAULT_EXPIRY"; sourceId: string }) {
  const t = await store.batchList(["obligations", "vault_records", "due_items"], { includeDeleted: true });
  const live = (rows: StoredRow[]) => rows.filter((r) => !r.deleted_at);
  const dueItems = live(t.due_items);

  const specs: DueSpec[] = [];
  const obligations = t.obligations.filter((o) => !only || (only.sourceType === "OBLIGATION" && o.id === only.sourceId));
  const records = t.vault_records.filter((r) => !only || (only.sourceType === "VAULT_EXPIRY" && r.id === only.sourceId));
  for (const o of obligations) specs.push(...obligationSpecs(o, today));
  for (const r of records) specs.push(...vaultExpirySpecs(r));

  const existing = dueItems.filter((d) =>
    only
      ? d.source_type === only.sourceType && d.source_id === only.sourceId
      : d.source_type === "OBLIGATION" || d.source_type === "VAULT_EXPIRY",
  );
  // A source that was hard-removed from the sheet still has items; they get cancelled because nothing wants them.
  const plan = planChanges(specs, existing);
  await applyPlan(store, plan);
  return plan;
}
