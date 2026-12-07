"use client";

import { useId } from "react";
import { cx } from "@/lib/cx";

type Option<V extends string> = { value: V; label: string; count?: number };

/**
 * Single-choice filter as a row of pills that scrolls sideways on narrow
 * screens instead of squeezing labels. A radio group under the hood.
 */
export function FilterChips<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option<V>[];
  value: V;
  onChange: (value: V) => void;
}) {
  const name = useId();
  return (
    // A div, not a fieldset: Chrome sizes fieldsets to their content, which
    // would widen the page instead of letting the row scroll.
    <div role="radiogroup" aria-label={label} className="-mx-4 sm:mx-0">
      <div className="flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:px-0">
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              "relative flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[0.9375rem] font-medium whitespace-nowrap select-none",
              "transition-[background-color,color,transform] duration-150 active:scale-[0.97]",
              "has-[:focus-visible]:shadow-[var(--focus-ring)]",
              o.value === value ? "bg-label text-bg" : "bg-fill text-label",
            )}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={o.value === value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
            {o.count !== undefined && <span className="tabular-nums opacity-60">{o.count}</span>}
          </label>
        ))}
      </div>
    </div>
  );
}
