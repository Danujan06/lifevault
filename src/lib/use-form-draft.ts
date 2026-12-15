"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { toast } from "sonner";
import { findCardNumbers } from "@/lib/card-guard";

/**
 * Keeps what you typed in a form when the page goes away before you save: mostly the PIN lock,
 * which jumps to /lock after you switch apps and comes back to the same page once unlocked.
 *
 * Drafts live in sessionStorage (this tab only, gone when it closes), expire after
 * DRAFT_MAX_AGE_MS, and are cleared on save, on cancel and on sign-out. Never kept:
 * password and file inputs, hidden inputs, anything inside [data-no-draft] (secure text), and any
 * value that looks like a card number. The vault form doesn't use this at all.
 */
const PREFIX = "lv-draft:";
export const DRAFT_MAX_AGE_MS = 2 * 60 * 60_000;

type Fields = Record<string, string | boolean>;
interface Draft {
  at: number;
  fields: Fields;
  extra?: unknown;
}

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** A field is known by its name, or by its id when it has none (controlled pickers like the payment type). */
const ident = (el: Field) => el.name || (el.id ? `#${el.id}` : "");

function draftable(el: Element): el is Field {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return false;
  if (!ident(el) || el.disabled || el.closest("[data-no-draft]")) return false;
  return !(el instanceof HTMLInputElement && ["password", "file", "hidden", "submit", "button", "reset"].includes(el.type));
}

/** Checkboxes sharing a name are told apart by value. */
const keyOf = (el: Field) => (el instanceof HTMLInputElement && el.type === "checkbox" && el.value !== "on" ? `${ident(el)}=${el.value}` : ident(el));

export function readFields(form: HTMLFormElement): Fields {
  const out: Fields = {};
  for (const el of Array.from(form.elements)) {
    if (!draftable(el)) continue;
    if (el instanceof HTMLInputElement && el.type === "checkbox") out[keyOf(el)] = el.checked;
    else if (el instanceof HTMLInputElement && el.type === "radio") {
      if (el.checked) out[ident(el)] = el.value;
    } else if (findCardNumbers(el.value).length === 0) out[ident(el)] = el.value;
  }
  return out;
}

/** Sets a value so React sees it (its onChange runs), which also reveals fields that depend on it. */
function setValue(el: Field, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Applies saved values; returns how many fields it could not find yet (they may appear after a re-render). */
export function applyFields(form: HTMLFormElement, fields: Fields): number {
  let missing = 0;
  for (const [key, want] of Object.entries(fields)) {
    const els = Array.from(form.elements).filter((el): el is Field => draftable(el) && (keyOf(el) === key || ident(el) === key));
    if (els.length === 0) {
      missing++;
      continue;
    }
    for (const el of els) {
      if (el instanceof HTMLInputElement && el.type === "checkbox") {
        if (keyOf(el) === key && el.checked !== want) el.click();
      } else if (el instanceof HTMLInputElement && el.type === "radio") {
        if (el.value === want && !el.checked) el.click();
      } else if (typeof want === "string" && el.value !== want) setValue(el, want);
    }
  }
  return missing;
}

function load(key: string): Draft | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    if (!d || typeof d.at !== "number" || Date.now() - d.at > DRAFT_MAX_AGE_MS || typeof d.fields !== "object") {
      sessionStorage.removeItem(PREFIX + key);
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

/** Removes every saved draft (sign-out). */
export function clearAllDrafts() {
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX)) sessionStorage.removeItem(k);
  } catch {
    // storage unavailable: nothing to clear
  }
}

/**
 * Pass `attach` as the <form>'s ref. `key` names the form ("obligation:new", "memo:<id>").
 * `extra` is state the fields depend on but can't hold themselves (e.g. how many item rows):
 * `value` is saved with the fields, `restore` puts it back before the fields are filled in.
 * Call `clear()` once the form is saved or cancelled.
 */
export function useFormDraft<T = never>(key: string, extra?: { value: T; restore: (v: T) => void }) {
  const done = useRef(false);
  const formEl = useRef<HTMLFormElement | null>(null);
  const extraRef = useRef(extra);
  useLayoutEffect(() => {
    extraRef.current = extra;
  });

  const save = useCallback(() => {
    const form = formEl.current;
    if (done.current || !form) return;
    const fields = readFields(form);
    try {
      sessionStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), fields, extra: extraRef.current?.value } satisfies Draft));
    } catch {
      // storage full or blocked: the form still works, it just isn't kept
    }
  }, [key]);

  const clear = useCallback(() => {
    done.current = true;
    try {
      sessionStorage.removeItem(PREFIX + key);
    } catch {
      // nothing to clear
    }
  }, [key]);

  const attach = useCallback(
    (form: HTMLFormElement | null) => {
      if (!form) return;
      formEl.current = form;
      done.current = false;
      const draft = load(key);
      let cancelled = false;
      if (draft) {
        if (draft.extra !== undefined && extraRef.current) extraRef.current.restore(draft.extra as T);
        // Fields that depend on other fields (or on `extra`) render a moment later: a few passes.
        let pass = 0;
        const run = () => {
          if (cancelled) return;
          const missing = applyFields(form, draft.fields);
          if (missing > 0 && ++pass < 5) window.setTimeout(run, 60);
        };
        window.setTimeout(run, 0);
        toast("Restored what you were typing", {
          id: `draft-${key}`,
          action: {
            label: "Discard",
            onClick: () => {
              clear();
              window.location.reload();
            },
          },
        });
      }
      form.addEventListener("input", save);
      form.addEventListener("change", save);
      return () => {
        cancelled = true;
        form.removeEventListener("input", save);
        form.removeEventListener("change", save);
        if (formEl.current === form) formEl.current = null;
      };
    },
    [key, save, clear],
  );

  return { attach, clear, save };
}
