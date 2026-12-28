import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";

import { haptic } from "@/components/motion/interactive";
import { useLongPress } from "@/components/motion/use-long-press";
import { useSlidingPill } from "@/components/motion/use-sliding-pill";
import { scrollToTop } from "@/components/motion/use-scroll-chrome";
import { MiniPlayer } from "@/components/shell/mini-player";
import { QuickActions } from "@/components/shell/quick-actions";
import { useTabSwipe } from "@/components/shell/use-tab-swipe";
import { DISCOVER_SEARCH, MEMBER_NAV, isNavActive } from "@/lib/nav";

/** The tab whose press-and-hold opens the shortcuts. */
const HOLD_TAB = "/biblioteca";

/**
 * Phone and tablet navigation: four thumb-reachable tabs, with the
 * "Lendo agora" bar stacked on top so the book is always one tap away.
 * Tapping the tab you're on glides back to the top; holding Biblioteca
 * opens shortcuts; a clear sideways swipe on a main screen changes tab.
 */
export function Dock({ showMini = true }: { showMini?: boolean }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });
  // The tapped tab lights up instantly, before the new page has rendered.
  const [tapped, setTapped] = useState<string | null>(null);
  useEffect(() => setTapped(null), [pathname]);
  // Never leave a tab lit if the navigation didn't happen.
  useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => setTapped(null), 1500);
    return () => clearTimeout(t);
  }, [tapped]);

  useTabSwipe(pathname);

  const holdRef = useRef<HTMLAnchorElement>(null);
  const [menu, setMenu] = useState(false);
  const [menuByKey, setMenuByKey] = useState(false);
  // Mounted on first use only (it portals into <body>).
  const [menuUsed, setMenuUsed] = useState(false);
  const openMenu = (byKey = false) => {
    if (!byKey) haptic(12);
    setMenuByKey(byKey);
    setMenuUsed(true);
    setMenu(true);
  };
  const longPress = useLongPress(() => openMenu(), { ms: 450 });
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const activeIndex = MEMBER_NAV.findIndex((item) =>
    tapped ? tapped === item.to : isNavActive(pathname, item),
  );
  useSlidingPill(navRef, pillRef, activeIndex, (item) => {
    const anchor = item.querySelector<HTMLElement>("[data-pill-anchor]") ?? item;
    return {
      x: item.offsetLeft + anchor.offsetLeft,
      y: item.offsetTop + anchor.offsetTop,
      w: anchor.offsetWidth,
      h: anchor.offsetHeight,
    };
  });
  useEffect(() => setMenu(false), [pathname]);

  return (
    <div className="vt-dock pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 lg:hidden">
      {/* Fades the page out under the bar so text never collides with it. */}
      <div className="absolute inset-x-[-12px] -bottom-6 -top-16 -z-10 bg-gradient-to-b from-transparent via-background/85 to-background" />
      <div className="pointer-events-auto mx-auto flex max-w-md flex-col gap-2">
        {showMini && <MiniPlayer />}
        <nav
          ref={navRef}
          aria-label="Navegação"
          className="glass-bar relative flex h-[66px] items-center justify-around rounded-[26px] px-2"
        >
          {/* The active tab's glow: one element that slides on the
              compositor (see useSlidingPill). */}
          <span
            ref={pillRef}
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 rounded-full bg-accent-soft opacity-0"
          />
          {MEMBER_NAV.map((item) => {
            const active = tapped ? tapped === item.to : isNavActive(pathname, item);
            // Already on this tab's own screen (an Explorar search or
            // category still goes back to plain Explorar).
            const here = pathname === item.to && (item.to !== "/descobrir" || !searchStr);
            const holds = item.to === HOLD_TAB;
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                ref={holds ? holdRef : undefined}
                to={item.to}
                search={item.to === "/descobrir" ? DISCOVER_SEARCH : undefined}
                data-fly-target={item.to === "/biblioteca" ? "biblioteca" : undefined}
                data-tour={`nav${item.to}`}
                data-pill-item
                {...(holds ? longPress.handlers : {})}
                onKeyDown={
                  holds
                    ? (e) => {
                        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
                          e.preventDefault();
                          openMenu(true);
                        }
                      }
                    : undefined
                }
                aria-keyshortcuts={holds ? "Shift+F10" : undefined}
                aria-describedby={holds ? "dock-hold-hint" : undefined}
                onClick={(e) => {
                  if (holds && longPress.consumeClick()) {
                    e.preventDefault();
                    return;
                  }
                  haptic(5);
                  if (here) {
                    e.preventDefault();
                    scrollToTop();
                    return;
                  }
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  // Light the tab and start its glow sliding first, then
                  // change page on the next frame: the glow runs on the
                  // compositor, so mounting the new page can't stall it.
                  e.preventDefault();
                  flushSync(() => setTapped(item.to));
                  const to = item.to;
                  requestAnimationFrame(() =>
                    setTimeout(() =>
                      navigate({
                        to,
                        search: to === "/descobrir" ? DISCOVER_SEARCH : undefined,
                      } as never),
                    ),
                  );
                }}
                aria-current={active ? "page" : undefined}
                className={`press relative flex min-w-0 max-w-[84px] flex-1 select-none flex-col items-center gap-1 py-2 text-[10.5px] font-semibold transition-colors [-webkit-touch-callout:none] ${
                  active ? "text-foreground" : "text-faint"
                }`}
              >
                <span
                  data-pill-anchor
                  className="relative grid h-[26px] w-[42px] place-items-center"
                >
                  {/* Same element on and off: replacing the node under the
                      finger made iOS drop the tap (tab needed a 2nd tap).
                      The little hop is a CSS animation (compositor). */}
                  <span className={`pointer-events-none relative ${active ? "dock-pop" : ""}`}>
                    <Icon
                      className={`h-[21px] w-[21px] ${active ? "text-gold" : ""}`}
                      strokeWidth={active ? 2.2 : 1.8}
                    />
                  </span>
                </span>
                <span className="pointer-events-none relative truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <span id="dock-hold-hint" className="sr-only">
          Toque e segure para ver atalhos
        </span>
      </div>
      {menuUsed && (
        <QuickActions
          open={menu}
          fromKeyboard={menuByKey}
          anchorRef={holdRef}
          onClose={(opts) => {
            setMenu(false);
            if (opts?.restoreFocus) holdRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}
