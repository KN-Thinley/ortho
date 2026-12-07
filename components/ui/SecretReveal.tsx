"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { t } from "@/messages";

/** Shows a one-time secret (e.g. a temporary password) with a copy button. */
export function SecretReveal({ label, value, hint }: { label: string; value: string; hint: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-footnote font-medium text-label-2">{label}</p>
      <div className="flex items-center gap-2 rounded-control bg-fill p-1.5 pl-4">
        <output className="flex-1 font-mono text-[1.25rem] tracking-wider select-all" aria-label={label}>
          {value}
        </output>
        <Button
          type="button"
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          }}
          aria-live="polite"
        >
          {copied ? t("admin.users.copied") : t("admin.users.copy")}
        </Button>
      </div>
      <p className="text-footnote text-label-3">{hint}</p>
    </div>
  );
}
