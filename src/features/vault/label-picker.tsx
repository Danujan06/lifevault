"use client";

import { useRef, useState } from "react";
import { selectClass } from "@/components/form-bits";
import { Input } from "@/components/ui/input";
import { FIELD_SUGGESTIONS } from "@/lib/vault-meta";

const CUSTOM = "__custom__";

/**
 * Label for a secure number: pick a common one, or "Custom label…" to type your own.
 * The final text is submitted through a hidden input called `name`.
 */
export function LabelPicker({
  id,
  name,
  ariaLabel,
  initial = "",
  invalid,
  describedBy,
  onEdit,
}: {
  id: string;
  name: string;
  ariaLabel: string;
  /** Label to start from when editing; one that isn't in the list opens as a custom label. */
  initial?: string;
  invalid?: boolean;
  describedBy?: string;
  onEdit?: () => void;
}) {
  const initialIsCustom = initial !== "" && !FIELD_SUGGESTIONS.includes(initial);
  const [choice, setChoice] = useState(initialIsCustom ? CUSTOM : initial);
  const [custom, setCustom] = useState(initialIsCustom ? initial : "");
  const customRef = useRef<HTMLInputElement>(null);
  const isCustom = choice === CUSTOM;

  return (
    <div className="space-y-2">
      <select
        id={id}
        aria-label={ariaLabel}
        aria-required="true"
        aria-invalid={invalid && !isCustom ? true : undefined}
        aria-describedby={describedBy}
        value={choice}
        onChange={(e) => {
          setChoice(e.target.value);
          onEdit?.();
          if (e.target.value === CUSTOM) requestAnimationFrame(() => customRef.current?.focus());
        }}
        className={selectClass}
      >
        <option value="">Choose a label…</option>
        {FIELD_SUGGESTIONS.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
        <option value={CUSTOM}>Custom label…</option>
      </select>
      {isCustom && (
        <Input
          id={`${id}-custom`}
          ref={customRef}
          aria-label={`${ariaLabel}, custom`}
          aria-required="true"
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          placeholder="Your own label, e.g. Blood group"
          maxLength={60}
          value={custom}
          onChange={(e) => {
            setCustom(e.target.value);
            onEdit?.();
          }}
          className="h-11 md:h-9"
        />
      )}
      <input type="hidden" name={name} value={isCustom ? custom.trim() : choice} />
    </div>
  );
}
