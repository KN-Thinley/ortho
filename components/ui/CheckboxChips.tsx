import { cx } from "@/lib/cx";

/** Multi-select as tappable chips; submits repeated `name` values. */
export function CheckboxChips({
  name,
  legend,
  hint,
  options,
  defaultSelected,
}: {
  name: string;
  legend: string;
  hint?: string;
  options: { value: number | string; label: string; lang?: string; sublabel?: string }[];
  defaultSelected: (number | string)[];
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-footnote font-medium text-label-2">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              "relative flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-fill px-4 text-[0.9375rem] select-none",
              "transition-[background-color,transform] duration-150 active:scale-[0.97]",
              "has-checked:bg-accent-soft has-checked:text-accent has-[:focus-visible]:shadow-[var(--focus-ring)]",
            )}
          >
            <input type="checkbox" name={name} value={o.value} defaultChecked={defaultSelected.includes(o.value)} className="sr-only" />
            <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 opacity-0 [label:has(:checked)_&]:opacity-100" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 8.5l3 3 7-7" />
            </svg>
            <span>{o.label}</span>
            {o.sublabel && (
              <span lang={o.lang} className="text-label-2">
                {o.sublabel}
              </span>
            )}
          </label>
        ))}
      </div>
      {hint && <p className="text-footnote text-label-3">{hint}</p>}
    </fieldset>
  );
}
