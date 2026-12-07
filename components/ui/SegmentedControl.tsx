"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { cx } from "@/lib/cx";
import { SPRING_DEFAULT } from "@/lib/motion";

type Option<V extends string> = { value: V; label: string };

/** iOS-style segmented control: a radio group with a sliding thumb. */
export function SegmentedControl<V extends string>({
  label,
  name,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  name?: string;
  options: readonly Option<V>[];
  value: V;
  onChange: (value: V) => void;
  className?: string;
}) {
  const groupId = useId();
  const reduceMotion = useReducedMotion();
  return (
    <fieldset className={cx("min-w-0", className)}>
      <legend className="sr-only">{label}</legend>
      <div className="flex rounded-[0.65rem] bg-fill p-0.5">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <label
              key={option.value}
              className="relative flex min-h-9 flex-1 cursor-pointer items-center justify-center px-3 text-[0.875rem] font-medium select-none has-[:focus-visible]:shadow-[var(--focus-ring)] has-[:focus-visible]:rounded-[0.55rem]"
            >
              {selected && (
                <motion.span
                  layoutId={`${groupId}-thumb`}
                  transition={reduceMotion ? { duration: 0 } : SPRING_DEFAULT}
                  className="absolute inset-0 rounded-[0.55rem] bg-surface shadow-sm dark:bg-fill-strong"
                />
              )}
              <input
                type="radio"
                name={name ?? groupId}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span className={cx("relative", selected ? "text-label" : "text-label-2")}>{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
