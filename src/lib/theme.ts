/**
 * App appearance — the whole app's look (Início, Biblioteca, Você…). The
 * reading surface has its own, independent themes in reader-store.ts.
 *
 * The preference is stored per device. "auto" follows the operating system
 * and switches live (claro by day, escuro by night); "sepia" is a warm paper
 * tone for people who read for long stretches and find white too bright.
 */

export type ResolvedTheme = "claro" | "sepia" | "escuro";
export type SiteTheme = "auto" | ResolvedTheme;

const STORAGE_KEY = "bookverse:theme";
const THEMES: SiteTheme[] = ["auto", "claro", "sepia", "escuro"];

/** Preferences saved by earlier versions of the app (the old ambiences). */
const LEGACY: Record<string, SiteTheme> = {
  dark: "escuro",
  noturna: "escuro",
  "meia-noite": "escuro",
  bordo: "escuro",
  contraste: "escuro",
  light: "claro",
  // The old paper ambiences come back as the paper theme they asked for.
  paper: "sepia",
  papel: "sepia",
  sépia: "sepia",
};

export const THEME_LABEL: Record<SiteTheme, string> = {
  auto: "Automático",
  claro: "Claro",
  sepia: "Sépia",
  escuro: "Escuro",
};

export const THEME_DESCRIPTION: Record<SiteTheme, string> = {
  auto: "Segue o claro ou escuro do seu aparelho",
  claro: "Branco e limpo, ótimo de dia",
  sepia: "Tom de papel, com menos brilho que o claro",
  escuro: "Confortável à noite",
};

/** Representative colours for swatches: background, surface, text, accent. */
export const THEME_PREVIEW: Record<
  ResolvedTheme,
  { bg: string; surface: string; fg: string; accent: string }
> = {
  claro: { bg: "#f4f3ef", surface: "#ffffff", fg: "#131313", accent: "#ff4d1a" },
  sepia: { bg: "#f2e8d5", surface: "#faf4e8", fg: "#2e2418", accent: "#c8431b" },
  escuro: { bg: "#0c0c0e", surface: "#18181b", fg: "#f3f2ee", accent: "#ff6436" },
};

/** Browser chrome colour (<meta name="theme-color">) for each theme. */
export const THEME_COLOR: Record<ResolvedTheme, string> = {
  claro: "#f4f3ef",
  sepia: "#f2e8d5",
  escuro: "#0c0c0e",
};

/** Any stored value (current, legacy or garbage) to a valid preference. */
export function normaliseTheme(value: string | null | undefined): SiteTheme {
  if (!value) return "auto";
  if ((THEMES as string[]).includes(value)) return value as SiteTheme;
  return LEGACY[value] ?? "auto";
}

export function getStoredTheme(): SiteTheme {
  if (typeof window === "undefined") return "auto";
  try {
    return normaliseTheme(localStorage.getItem(STORAGE_KEY));
  } catch {
    return "auto";
  }
}

export function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveTheme(theme: SiteTheme, prefersDark = systemPrefersDark()): ResolvedTheme {
  if (theme !== "auto") return theme;
  return prefersDark ? "escuro" : "claro";
}

/* ---- The switch: a circle of the new theme spreading from the tap ---- */

export interface ThemeOrigin {
  x: number;
  y: number;
}

/**
 * Radius that a circle centred on (x, y) needs to cover the whole
 * width × height viewport: the distance to the farthest corner.
 */
export function circleRadius(x: number, y: number, width: number, height: number): number {
  const cx = Math.min(Math.max(x, 0), width);
  const cy = Math.min(Math.max(y, 0), height);
  return Math.ceil(Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy)));
}

/**
 * Where a click/tap on `el` happened. Keyboard activation (Enter/Space)
 * reports 0,0 and `detail === 0`, so it falls back to the element's centre.
 */
export function originFromEvent(e: {
  clientX: number;
  clientY: number;
  detail: number;
  currentTarget: {
    getBoundingClientRect(): { left: number; top: number; width: number; height: number };
  };
}): ThemeOrigin {
  if (e.detail > 0 && (e.clientX !== 0 || e.clientY !== 0)) return { x: e.clientX, y: e.clientY };
  const r = e.currentTarget.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Duration of the circle, in ms. Short enough never to be in the way. */
export const THEME_SWITCH_MS = 560;

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition(): void;
};
let running: ViewTransitionLike | null = null;

function setMetaColor(resolved: ResolvedTheme) {
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLOR[resolved]);
}

export function applyTheme(theme: SiteTheme, persist = true, origin?: ThemeOrigin): ResolvedTheme {
  const resolved = resolveTheme(theme);
  if (typeof document === "undefined") return resolved;
  const root = document.documentElement;
  const swap = () => {
    root.setAttribute("data-theme", resolved);
    root.setAttribute("data-theme-pref", theme);
    setMetaColor(resolved);
  };

  // A second choice while the circle is still growing finishes the first
  // one at once (no queue of animations) and starts from there.
  running?.skipTransition();

  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => ViewTransitionLike;
  };
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const changes = root.getAttribute("data-theme") !== resolved;

  if (persist && changes && doc.startViewTransition && !reduce) {
    const x = origin?.x ?? window.innerWidth / 2;
    const y = origin?.y ?? window.innerHeight / 2;
    const r = circleRadius(x, y, window.innerWidth, window.innerHeight);
    // While set, styles.css turns off the page-to-page animation and the
    // colour transitions, so only the circle moves.
    root.setAttribute("data-theme-switch", "");
    const vt = doc.startViewTransition(swap);
    running = vt;
    // Any tap or key while it runs ends it right away.
    const stop = () => vt.skipTransition();
    window.addEventListener("pointerdown", stop, { once: true, capture: true });
    window.addEventListener("keydown", stop, { once: true, capture: true });
    vt.ready
      .then(() => {
        root.animate(
          {
            clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`],
          },
          {
            duration: THEME_SWITCH_MS,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {});
    vt.finished
      .catch(() => {})
      .finally(() => {
        window.removeEventListener("pointerdown", stop, { capture: true });
        window.removeEventListener("keydown", stop, { capture: true });
        if (running === vt) {
          running = null;
          root.removeAttribute("data-theme-switch");
        }
      });
  } else {
    // No View Transitions (or less motion): an instant swap. Colour
    // transitions are held for one frame so nothing fades half-way.
    root.setAttribute("data-theme-switch", "");
    swap();
    requestAnimationFrame(() => {
      if (!running) root.removeAttribute("data-theme-switch");
    });
  }

  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // storage unavailable — the choice just won't persist across reloads
    }
  }
  return resolved;
}

export function allThemes(): SiteTheme[] {
  return THEMES;
}

/**
 * Inline, render-blocking script for <head>: applies the stored appearance
 * before first paint (no flash), migrating old values on the way, and gives
 * the browser bar the theme's colour as soon as its meta tag exists.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var L=${JSON.stringify(LEGACY)},T=${JSON.stringify(THEMES)},C=${JSON.stringify(THEME_COLOR)};var v=localStorage.getItem('${STORAGE_KEY}')||'auto';if(L[v])v=L[v];if(T.indexOf(v)<0)v='auto';var r=v==='auto'?(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'escuro':'claro'):v;var d=document.documentElement;d.setAttribute('data-theme',r);d.setAttribute('data-theme-pref',v);document.addEventListener('DOMContentLoaded',function(){var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',C[d.getAttribute('data-theme')]||C.claro);});}catch(e){}})();`;
