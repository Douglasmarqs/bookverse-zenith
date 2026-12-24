/**
 * Leaving the old address (LEGACY_HOST) for SITE_URL, without losing what
 * only that address has.
 *
 *   boot script   nothing of ours in this browser ─► straight to the new one
 *   MoveGate      an account ─► syncs what is pending, says it, redirects
 *                 books only on this device ─► one tap opens the new address
 *                 and hands them over (address-move-transfer.ts)
 *
 * Nothing is ever deleted at the old address. This file is the plain logic:
 * what counts as "having something", what travels and what is accepted.
 */
import { LEGACY_HOST, SITE_URL } from "./site";

export const LEGACY_ORIGIN = `https://${LEGACY_HOST}`;
export const NEW_ORIGIN = new URL(SITE_URL).origin;
/** The page at the new address that receives the books. */
export const MOVE_PATH = "/mudanca";

/** What this device already handed over: { books: string[], progress: true } */
export const MOVED_KEY = "bookverse:moved";
/** "Agora não": the app keeps working here until this window closes. */
export const STAY_KEY = "bookverse:move-stay";

const PREFIX = "bookverse:";
const PROGRESS_PREFIX = "bookverse:reader:progress:";

export type StoreName = "epub" | "pdf";
export type BookRef = { store: StoreName; id: string };

export function isLeavingHost(hostname: string): boolean {
  return hostname === LEGACY_HOST && NEW_ORIGIN !== LEGACY_ORIGIN;
}

/** A file shared from another app waits in this address's cache: let the
 * import finish here; the book travels on the next visit. */
export function isExempt(search: string): boolean {
  return new URLSearchParams(search).has("compartilhado");
}

/** The same page at the new address. */
export function newAddressFor(loc: { pathname: string; search: string; hash: string }): string {
  const path = loc.pathname.startsWith("/") ? loc.pathname.replace(/^\/+/, "/") : "/";
  return `${NEW_ORIGIN}${path}${loc.search}${loc.hash}`;
}

/* ------------------------------ what travels ----------------------------- */

/** Bound to this browser's session, address or notification permission. */
const STAYS = new Set([
  "bookverse:had-session",
  "bookverse:push-token",
  "bookverse:install-banner-dismissed-at",
  "bookverse:new-address-closed",
  MOVED_KEY,
]);
/** Lists that are joined instead of kept as they are at the new address. */
const DEVICE_BOOKS_KEY = "bookverse:device-books";
const MERGED_MAPS = new Set([
  "bookverse:catalog-downloads",
  "bookverse:book-languages",
  "bookverse:reader:pending-progress:v1",
]);

export function travels(key: string): boolean {
  return key.startsWith(PREFIX) && !key.startsWith("bookverse:gbooks:") && !STAYS.has(key);
}

export function hasGuestProgress(keys: string[]): boolean {
  return keys.some((k) => k.startsWith(PROGRESS_PREFIX));
}

function parse(raw: string | null): unknown {
  try {
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}
const isMap = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const updatedAt = (raw: string | null): number => {
  const v = parse(raw);
  return isMap(v) && typeof v.updatedAt === "number" ? v.updatedAt : 0;
};

/**
 * The value to keep at the new address, or null to leave it alone. What the
 * reader already has there wins, except an older reading position.
 */
export function mergeSetting(key: string, mine: string | null, incoming: string): string | null {
  if (!travels(key)) return null;
  if (mine === null) return incoming;
  if (key.startsWith(PROGRESS_PREFIX)) {
    return updatedAt(incoming) > updatedAt(mine) ? incoming : null;
  }
  const a = parse(mine);
  const b = parse(incoming);
  if (key === DEVICE_BOOKS_KEY && Array.isArray(a) && Array.isArray(b)) {
    const have = new Set(a.map((x: { id?: unknown }) => x?.id));
    const extra = b.filter((x: { id?: unknown }) => x?.id && !have.has(x.id));
    return extra.length ? JSON.stringify([...a, ...extra]) : null;
  }
  if (MERGED_MAPS.has(key) && isMap(a) && isMap(b)) return JSON.stringify({ ...b, ...a });
  return null;
}

/* --------------------------- what was already sent ----------------------- */

export type Moved = { books: string[]; progress: boolean };

export function readMoved(raw: string | null): Moved {
  const v = parse(raw);
  if (!isMap(v)) return { books: [], progress: false };
  return {
    books: Array.isArray(v.books) ? v.books.filter((x): x is string => typeof x === "string") : [],
    progress: v.progress === true,
  };
}

/* ------------------------------- messages -------------------------------- */

/** Old address → new one. */
export type ToNew =
  | { type: "bookverse-move:settings"; entries: [string, string][] }
  | { type: "bookverse-move:book"; store: StoreName; record: { id: string }; n: number; of: number }
  | { type: "bookverse-move:end" };
/** New address → old one. `ok` answers each message, in order. */
export type ToOld =
  | { type: "bookverse-move:ready" }
  | { type: "bookverse-move:ok" }
  | { type: "bookverse-move:fail" };

/** Accepts only well-formed messages (the origin is checked by the caller). */
export function parseToNew(data: unknown): ToNew | null {
  if (!isMap(data)) return null;
  if (data.type === "bookverse-move:end") return { type: data.type };
  if (data.type === "bookverse-move:settings" && Array.isArray(data.entries)) {
    const entries = data.entries.filter(
      (e): e is [string, string] =>
        Array.isArray(e) &&
        e.length === 2 &&
        e.every((x) => typeof x === "string") &&
        travels(e[0]),
    );
    return { type: data.type, entries };
  }
  if (data.type === "bookverse-move:book" && isMap(data.record)) {
    const { store, record } = data;
    const id = record.id;
    if (store !== "epub" && store !== "pdf") return null;
    if (typeof id !== "string" || !id.startsWith(`${store}-`)) return null;
    return {
      type: data.type,
      store,
      record: record as { id: string },
      n: Number(data.n) || 1,
      of: Number(data.of) || 1,
    };
  }
  return null;
}

/* ------------------------------ boot script ------------------------------ */

/**
 * First thing in <head>. At the old address: someone with nothing of ours in
 * this browser goes straight to the new one; for everybody else the page
 * stays covered (never for more than 5 s) until MoveGate decides, so the old
 * app doesn't flash. Does nothing anywhere else, or offline.
 */
export const MOVE_BOOT_SCRIPT =
  NEW_ORIGIN === LEGACY_ORIGIN
    ? ""
    : `(function(){try{var l=location;if(l.hostname!=='${LEGACY_HOST}'||navigator.onLine===false||/[?&]compartilhado=/.test(l.search))return;var has=false;try{for(var i=0;i<localStorage.length;i++){if(localStorage.key(i).indexOf('${PREFIX}')===0){has=true;break}}if(sessionStorage.getItem('${STAY_KEY}'))return}catch(e){}if(!has){l.replace('${NEW_ORIGIN}'+l.pathname.replace(/^\\/+/,'/')+l.search+l.hash);return}sessionStorage.setItem('bookverse:intro-session','1');var d=document.documentElement;d.setAttribute('data-moving','');setTimeout(function(){d.removeAttribute('data-moving')},5000)}catch(e){}})();`;
