import { useId, type InputHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

export type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  errors?: string[];
};

/** Labelled input with inline hint/error wired to aria-describedby. */
export function Field({ label, hint, errors, className, id, ...input }: FieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = errors?.length ? `${inputId}-error` : undefined;

  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={inputId} className="text-footnote font-medium text-label-2">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={cx(hintId, errorId) || undefined}
        {...input}
        className={cx(
          "min-h-11 w-full rounded-control bg-fill px-3.5 text-[1.0625rem] text-label placeholder:text-label-3",
          "transition-shadow duration-150",
          errorId && "outline-2 -outline-offset-2 outline-danger",
        )}
      />
      {hint && !errorId && (
        <p id={hintId} className="text-footnote text-label-3">
          {hint}
        </p>
      )}
      {errorId && (
        <p id={errorId} className="text-footnote text-danger">
          {errors!.join(" ")}
        </p>
      )}
    </div>
  );
}
