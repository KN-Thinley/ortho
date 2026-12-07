"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { cx } from "@/lib/cx";
import { DOTTED_CIRCLE, dropLastCodePoint, KEY_SETS, SHAD, TSHEG, type DzKey, type KeySet } from "@/lib/dz/keys";
import { FADE, SPRING_DEFAULT } from "@/lib/motion";
import { t } from "@/messages";

type TextField = HTMLInputElement | HTMLTextAreaElement;

function isDzField(el: EventTarget | null): el is TextField {
  return (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.lang === "dz";
}

/** Replace the field's selection and notify React (onChange) like real typing. */
function replaceSelection(field: TextField, text: string, deleteBackward = false) {
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  if (deleteBackward && start === end) {
    const before = dropLastCodePoint(field.value.slice(0, start));
    field.setRangeText("", before.length, start, "end");
  } else {
    field.setRangeText(text, start, end, "end");
  }
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Compact on-screen Dzongkha keyboard, collapsed by default. Types into the
 * Dzongkha field (any input with lang="dz") that was focused last, at its
 * cursor. Tapping a key doesn't take focus away from the field.
 */
export function DzPalette({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [set, setSet] = useState<KeySet>("letters");
  const target = useRef<TextField | null>(null);
  const panelId = useId();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const remember = (e: FocusEvent) => {
      if (isDzField(e.target)) target.current = e.target;
    };
    document.addEventListener("focusin", remember);
    return () => document.removeEventListener("focusin", remember);
  }, []);

  function press(k: DzKey | "delete") {
    const field = target.current?.isConnected ? target.current : document.querySelector<TextField>("input[lang=dz], textarea[lang=dz]");
    if (!field || field.disabled || field.readOnly) return;
    target.current = field;
    if (k === "delete") replaceSelection(field, "", true);
    else replaceSelection(field, k.char);
  }

  return (
    <div className={cx("flex flex-col gap-2", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center gap-2 self-start rounded-full px-3 text-[0.9375rem] font-medium text-accent transition-transform duration-150 hover:bg-fill active:scale-[0.97]"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <rect x="2.5" y="5.5" width="19" height="13" rx="2.5" />
          <path d="M6 9.5h.01M9.5 9.5h.01M13 9.5h.01M16.5 9.5h1.5M6 12.5h.01M9.5 12.5h.01M13 12.5h.01M16.5 12.5h.01M8 15.5h8" />
        </svg>
        {t("palette.toggle")}
        <svg aria-hidden viewBox="0 0 16 16" className={cx("size-3.5 transition-transform duration-200", open && "rotate-180")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            role="group"
            aria-label={t("palette.toggle")}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, height: "auto" }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={reduceMotion ? FADE : SPRING_DEFAULT}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-3 rounded-card bg-surface-2 p-3">
              <SegmentedControl
                label={t("palette.keySet")}
                value={set}
                onChange={setSet}
                options={[
                  { value: "letters", label: t("palette.letters") },
                  { value: "vowels", label: t("palette.vowels") },
                  { value: "numbers", label: t("palette.numbers") },
                ]}
              />
              <div className="grid grid-cols-6 gap-1.5 min-[400px]:grid-cols-8 sm:grid-cols-10">
                {KEY_SETS[set].map((k) => (
                  <Key key={k.name} k={k} onPress={() => press(k)} />
                ))}
              </div>
              <div className="grid grid-cols-[1fr_1fr_1.5fr] gap-1.5">
                <Key k={TSHEG} onPress={() => press(TSHEG)} />
                <Key k={SHAD} onPress={() => press(SHAD)} />
                <button
                  type="button"
                  aria-label={t("palette.delete")}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => press("delete")}
                  className="grid min-h-11 place-items-center rounded-[0.6rem] bg-fill-strong text-label transition-transform duration-100 active:scale-95 active:bg-fill"
                >
                  <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
                    <path d="M9 5h11v14H9l-6-7z" />
                    <path d="M12.5 9.5l5 5M17.5 9.5l-5 5" />
                  </svg>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Key({ k, onPress }: { k: DzKey; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-label={k.name}
      // Keep focus (and the cursor) in the text field.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPress}
      className="grid min-h-11 place-items-center rounded-[0.6rem] bg-surface text-label shadow-[0_1px_0_rgb(0_0_0/0.12)] transition-transform duration-100 active:scale-95 active:bg-fill-strong dark:bg-fill-strong dark:shadow-none"
    >
      <span lang="dz" aria-hidden className="leading-none">
        {k.combining ? DOTTED_CIRCLE + k.char : k.char}
      </span>
    </button>
  );
}
