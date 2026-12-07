import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

type Tone = "error" | "success" | "info";

const TONES: Record<Tone, string> = {
  error: "bg-danger-soft text-danger",
  success: "bg-success-soft text-success",
  info: "bg-accent-soft text-label",
};

/** Inline status message. Errors are announced immediately (role=alert). */
export function Notice({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx("rounded-control px-3.5 py-3 text-[0.9375rem] leading-snug", TONES[tone])}
    >
      {children}
    </div>
  );
}
