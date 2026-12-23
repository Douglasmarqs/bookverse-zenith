import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FilePlus2, NotebookPen, PenLine, Search, type LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import { openCommandPalette } from "@/lib/command-palette-store";

type Action = {
  label: string;
  icon: LucideIcon;
  run: (go: ReturnType<typeof useNavigate>) => void;
};

const ACTIONS: Action[] = [
  {
    label: "Adicionar livro",
    icon: FilePlus2,
    run: (go) => void go({ to: "/adicionar", search: {} as never }),
  },
  { label: "Buscar livro", icon: Search, run: () => openCommandPalette() },
  { label: "Diário de leitura", icon: NotebookPen, run: (go) => void go({ to: "/diario" }) },
  {
    label: "Escrever na Comunidade",
    icon: PenLine,
    run: (go) => void go({ to: "/comunidade", search: { escrever: true } }),
  },
];

const MENU_W = 272;
const SPRING = [0.34, 1.56, 0.64, 1] as const;

/**
 * Shortcuts opened by holding the Biblioteca tab. A small menu above the
 * dock: arrow keys move, Esc or a tap outside closes, focus returns to the
 * tab it came from.
 */
export function QuickActions({
  open,
  onClose,
  anchorRef,
  fromKeyboard = false,
}: {
  open: boolean;
  /** Opened with the keyboard: the first shortcut gets focus (and its
   * ring). After a press-and-hold the menu itself takes focus instead, so
   * nothing looks pre-selected under the finger. */
  fromKeyboard?: boolean;
  onClose: (opts?: { restoreFocus?: boolean }) => void;
  /** The tab that was held: the menu points at it. */
  anchorRef: RefObject<HTMLElement | null>;
}) {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; bottom: number; originX: number } | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const a = anchorRef.current;
      const nav = a?.closest("nav");
      if (!a || !nav) return;
      const ar = a.getBoundingClientRect();
      const nr = nav.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const w = Math.min(MENU_W, vw - 24);
      const center = ar.left + ar.width / 2;
      const left = Math.min(Math.max(12, center - w * 0.62), vw - 12 - w);
      setPos({ left, bottom: window.innerHeight - nr.top + 10, originX: center - left });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, anchorRef]);

  // Move focus into the menu so the keyboard and screen readers land in it.
  // After a press-and-hold the browser still sends the tap's mouse events
  // when the finger lifts, which would pull focus back to the tab: focus
  // again once that click has gone by.
  useEffect(() => {
    if (!open || !pos) return;
    const focusFirst = () => {
      const menu = menuRef.current;
      if (!menu || menu.contains(document.activeElement)) return;
      const target = fromKeyboard ? menu.querySelector<HTMLElement>("[role=menuitem]") : menu;
      target?.focus({ preventScroll: true });
    };
    const id = requestAnimationFrame(focusFirst);
    const onClick = () => requestAnimationFrame(focusFirst);
    document.addEventListener("click", onClick, { capture: true, once: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current({ restoreFocus: true });
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("click", onClick, { capture: true });
      document.removeEventListener("keydown", onKey);
    };
  }, [open, pos, fromKeyboard]);

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const move = (n: number) => items[(n + items.length) % items.length]?.focus();
    if (e.key === "ArrowDown") move(i + 1);
    else if (e.key === "ArrowUp") move(i < 0 ? items.length - 1 : i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(items.length - 1);
    else if (e.key === "Tab") return onClose();
    else return;
    e.preventDefault();
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && pos && (
        <>
          {/* A tap outside only closes the menu; it doesn't also press
              whatever was underneath. */}
          <motion.div
            key="qa-scrim"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onPointerDown={(e) => {
              e.preventDefault();
              onClose();
            }}
            className="fixed inset-0 z-[60] bg-black/15 lg:hidden"
          />
          <motion.div
            key="qa-menu"
            ref={menuRef}
            role="menu"
            tabIndex={-1}
            aria-label="Atalhos"
            onKeyDown={onKeyDown}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 6 }}
            transition={
              reduce
                ? { duration: 0.12 }
                : { duration: 0.32, ease: SPRING, opacity: { duration: 0.16 } }
            }
            style={{
              left: pos.left,
              bottom: pos.bottom,
              width: Math.min(MENU_W, document.documentElement.clientWidth - 24),
              transformOrigin: `${pos.originX}px 100%`,
            }}
            className="fixed z-[61] rounded-[22px] bg-card p-1.5 outline-none shadow-[0_24px_48px_-16px_rgb(0_0_0/0.45),inset_0_0_0_1px_var(--border)] lg:hidden"
          >
            <p className="px-3 pb-1 pt-2 text-[12px] font-semibold text-faint">Atalhos</p>
            {ACTIONS.map((a) => {
              const Icon = a.icon;
              return (
                <button
                  key={a.label}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => {
                    onClose();
                    a.run(navigate);
                  }}
                  className="press flex min-h-12 w-full items-center gap-3 rounded-[16px] px-2.5 text-left text-[15px] font-semibold outline-none transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:ring-2 focus-visible:ring-gold/60 active:bg-surface-2"
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary">
                    <Icon className="h-[17px] w-[17px]" strokeWidth={2} />
                  </span>
                  <span className="min-w-0 leading-tight">{a.label}</span>
                </button>
              );
            })}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}
