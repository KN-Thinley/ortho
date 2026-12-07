import { useId, type TextareaHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

export type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  hint?: string;
  errors?: string[];
};

/** Labelled multi-line field; same anatomy as Field. */
export function TextArea({ label, hint, errors, className, id, ...area }: TextAreaProps) {
  const autoId = useId();
  const areaId = id ?? autoId;
  const hintId = hint ? `${areaId}-hint` : undefined;
  const errorId = errors?.length ? `${areaId}-error` : undefined;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={areaId} className="text-footnote font-medium text-label-2">
        {label}
      </label>
      <textarea
        id={areaId}
        rows={3}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={cx(hintId, errorId) || undefined}
        {...area}
        className={cx(
          "w-full resize-y rounded-control bg-fill px-3.5 py-2.5 text-[1.0625rem] text-label placeholder:text-label-3",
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
