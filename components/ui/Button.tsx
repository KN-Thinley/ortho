"use client";

import type { ButtonHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "secondary" | "plain" | "destructive";
type Size = "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-on-accent active:bg-accent-pressed",
  secondary: "bg-fill text-accent active:bg-fill-strong",
  plain: "bg-transparent text-accent active:bg-fill",
  destructive: "bg-danger-soft text-danger active:bg-fill-strong",
};

const SIZES: Record<Size, string> = {
  md: "min-h-11 px-4 text-[0.9375rem]",
  lg: "min-h-[3.25rem] px-5 text-[1.0625rem]",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  /** Shows a spinner and blocks repeat submits while an action runs. */
  pending?: boolean;
};

/**
 * Press feedback happens on pointer-down (:active) and is instant; release
 * eases back. Minimum 44px hit target.
 */
export function Button({
  variant = "primary",
  size = "md",
  pending = false,
  disabled,
  className,
  children,
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      // While pending the button stays focusable (a disabled button drops
      // focus to <body>) but ignores presses.
      disabled={disabled}
      aria-disabled={pending || undefined}
      aria-busy={pending || undefined}
      onClick={(e) => {
        if (pending) return e.preventDefault();
        onClick?.(e);
      }}
      className={cx(
        "relative inline-flex select-none items-center justify-center gap-2 rounded-control font-semibold",
        "transition-[transform,background-color] duration-150 ease-out active:scale-[0.97] active:duration-75",
        "disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-progress aria-disabled:opacity-70",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
    >
      {pending && (
        <span
          aria-hidden
          className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
        />
      )}
      {children}
    </button>
  );
}
