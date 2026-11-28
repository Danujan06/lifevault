import type { Store, StoredRow } from "@/server/store/types";

export type SearchModule = "vault" | "payments" | "purchases" | "memos" | "todos";

export interface SearchHit {
  module: SearchModule;
  id: string;
  title: string;
  subtitle: string;
  href: string;
  /** Higher is better: title matches beat matches in notes. */
  score: number;
}

import { normalise } from "@/lib/text";

export { normalise };

/**
 * Every word of the query must appear somewhere in the fields; the score favours the first
 * field (the title). Encrypted cells (enc:...) are never searched.
 */
export function scoreFields(words: string[], fields: string[]): number {
  const plain = fields.map((f) => (f && !f.startsWith("enc:") ? normalise(f) : ""));
  let score = 0;
  for (const w of words) {
    const idx = plain.findIndex((f) => f.includes(w));
    if (idx < 0) return 0;
    score += idx === 0 ? (plain[0].startsWith(w) ? 4 : 3) : 1;
  }
  return score;
}

const join = (...xs: string[]) => xs.filter(Boolean).join(" · ");

/** Global search over non-secret text: documents, payments, purchases (items and stores) and memos. */
export async function search(store: Store, q: string, module?: SearchModule, limit = 40): Promise<SearchHit[]> {
  const words = normalise(q).split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const want = (m: SearchModule) => !module || module === m;
  const t = await store.batchList(["vault_records", "obligations", "invoices", "purchase_items", "memos", "tasks"]);
  const hits: SearchHit[] = [];
  const add = (module: SearchModule, r: StoredRow, title: string, subtitle: string, href: string, fields: string[]) => {
    const score = scoreFields(words, fields);
    if (score) hits.push({ module, id: r.id, title, subtitle, href, score });
  };

  if (want("vault")) {
    for (const r of t.vault_records) add("vault", r, r.title, join(r.issuer, r.expiry_date && `expires ${r.expiry_date}`), `/vault/${r.id}`, [r.title, r.issuer, r.category, r.tags, r.notes]);
  }
  if (want("payments")) {
    for (const o of t.obligations) add("payments", o, o.title, join(o.provider, o.card_last4 && `••${o.card_last4}`), `/payments/${o.id}`, [o.title, o.provider, o.type, o.tags, o.notes]);
  }
  if (want("purchases")) {
    const invoices = new Map(t.invoices.map((i) => [i.id, i]));
    for (const it of t.purchase_items) {
      const inv = invoices.get(it.invoice_id);
      if (!inv) continue;
      add("purchases", it, it.item_name, join([it.brand, it.model].filter(Boolean).join(" "), inv.store, inv.purchase_date), `/purchases/${inv.id}#item-${it.id}`, [
        it.item_name,
        it.brand,
        it.model,
        it.serial_no,
        inv.store,
        inv.tags,
        it.notes,
        inv.notes,
      ]);
    }
  }
  if (want("memos")) {
    for (const m of t.memos) add("memos", m, m.title, m.remind_on ? `reminder ${m.remind_on}` : m.body.slice(0, 80), `/memos/${m.id}`, [m.title, m.tags, m.body]);
  }
  if (want("todos")) {
    for (const k of t.tasks) add("todos", k, k.title, k.repeat && k.repeat !== "NONE" ? `repeats ${k.repeat.toLowerCase()}` : k.start_date, "/todos", [k.title, k.notes]);
  }
  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}
