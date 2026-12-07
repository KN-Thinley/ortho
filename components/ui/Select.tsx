import { useId, type SelectHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: { value: string; label: string }[];
  errors?: string[];
};

/** Labelled native select (native pickers are the best on phones). */
export function Select({ label, options, errors, className, id, ...select }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const errorId = errors?.length ? `${selectId}-error` : undefined;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={selectId} className="text-footnote font-medium text-label-2">
        {label}
      </label>
      <div className="relative">
        <select
          id={selectId}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={errorId}
          {...select}
          className={cx(
            "min-h-11 w-full appearance-none rounded-control bg-fill pr-10 pl-3.5 text-[1.0625rem] text-label",
            errorId && "outline-2 -outline-offset-2 outline-danger",
          )}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <svg aria-hidden viewBox="0 0 16 16" className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-label-2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6l4 4 4-4" />
        </svg>
      </div>
      {errorId && (
        <p id={errorId} className="text-footnote text-danger">
          {errors!.join(" ")}
        </p>
      )}
    </div>
  );
}
