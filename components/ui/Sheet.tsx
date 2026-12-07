"use client";

import { AnimatePresence, motion, useDragControls, useReducedMotion, type PanInfo } from "motion/react";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { useMediaQuery } from "@/lib/hooks/useMediaQuery";
import { FADE, projectMomentum, SPRING_DEFAULT } from "@/lib/motion";
import { t } from "@/messages";

type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Optional line under the title. */
  description?: string;
  children: ReactNode;
};

/**
 * Modal sheet: slides up from the bottom on phones (drag the handle down to
 * dismiss), springs in centred on larger screens. Built on <dialog> for focus
 * trapping, Esc and top-layer stacking. Reduced motion → cross-fade.
 */
/**
 * The element that opened each sheet. When one sheet opens another (actions →
 * edit), the second inherits the first's opener, so focus returns to the
 * original trigger once the chain closes.
 */
const openers = new WeakMap<HTMLDialogElement, HTMLElement>();

function findOpener(): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null;
  const parentSheet = active?.closest("dialog");
  return (parentSheet && openers.get(parentSheet)) || active;
}

export function Sheet(props: SheetProps) {
  return <AnimatePresence>{props.open && <SheetDialog key="sheet" {...props} />}</AnimatePresence>;
}

function SheetDialog({ onClose, title, description, children }: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const reduceMotion = useReducedMotion();
  const isPhone = useMediaQuery("(max-width: 639px)", true);
  const dragControls = useDragControls();

  // Layout effect: its cleanup runs before React detaches the <dialog>.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = findOpener();
    if (opener) openers.set(dialog, opener);
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.close();
      // Defer so a sheet opening in the same commit can claim focus first.
      queueMicrotask(() => {
        if (opener?.isConnected && !document.querySelector("dialog[open]")) opener.focus();
      });
    };
  }, []);

  function onDragEnd(_: PointerEvent, info: PanInfo) {
    const height = panelRef.current?.offsetHeight ?? 1;
    // Decide from where the flick is *going*, not where the finger let go.
    const restingOffset = info.offset.y + projectMomentum(info.velocity.y);
    if (restingOffset > height * 0.4) onClose();
  }

  const slide = isPhone && !reduceMotion;
  const panelMotion = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: FADE }
    : slide
      ? { initial: { y: "100%" }, animate: { y: 0 }, exit: { y: "100%" }, transition: SPRING_DEFAULT }
      : {
          initial: { opacity: 0, scale: 0.96, y: 8 },
          animate: { opacity: 1, scale: 1, y: 0 },
          exit: { opacity: 0, scale: 0.96, y: 8 },
          transition: SPRING_DEFAULT,
        };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(e) => {
        e.preventDefault(); // let the exit animation run
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-transparent p-0 text-label backdrop:bg-transparent"
    >
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-black/35 dark:bg-black/55"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={FADE}
        onClick={onClose}
      />
      <motion.div
        ref={panelRef}
        {...panelMotion}
        drag={slide ? "y" : false}
        dragListener={false}
        dragControls={dragControls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.04, bottom: 0.9 }}
        onDragEnd={onDragEnd}
        className="absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-[1.5rem] bg-surface pb-[env(safe-area-inset-bottom)] shadow-2xl sm:inset-x-auto sm:top-1/2 sm:left-1/2 sm:bottom-auto sm:max-h-[85dvh] sm:w-[min(32rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-card sm:pb-0"
      >
        <div
          className="flex shrink-0 touch-none flex-col px-5 pt-2 sm:pt-5"
          onPointerDown={(e) => slide && dragControls.start(e)}
        >
          <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-fill-strong sm:hidden" />
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 id={titleId} className="text-headline">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="mt-1 text-[0.9375rem] text-label-2">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close")}
              className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-label-2 transition-transform duration-150 hover:bg-fill active:scale-90"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-5">{children}</div>
      </motion.div>
    </dialog>
  );
}
