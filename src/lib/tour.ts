/**
 * Lumi's first-run tour. Seen (or skipped) once per account: stored at
 * users/{uid}/preferences/tour (owner-only in firestore.rules) and mirrored
 * in localStorage so it never flashes again on this device. Guests keep it
 * only on the device.
 */
import { doc, getDoc, setDoc } from "firebase/firestore";

import { withFallback } from "./async-utils";
import { getFirebase } from "./firebase";

export interface TourState {
  /** "done" = went through it; "skipped" = closed early. */
  status: "done" | "skipped";
  at: number;
  version: number;
}

/** Bump to show a new tour to everyone after a big change. */
export const TOUR_VERSION = 1;

const key = (uid: string) => `bookverse:tour:${uid}`;
/** A guest's tour also counts for the account they create right after it. */
const DEVICE = "device";

function readLocal(uid: string): TourState | null {
  try {
    const raw = localStorage.getItem(key(uid));
    return raw ? (JSON.parse(raw) as TourState) : null;
  } catch {
    return null;
  }
}

/** Has this person already seen (or skipped) the current tour? */
export async function tourSeen(uid: string, guest: boolean): Promise<boolean> {
  const local = readLocal(uid);
  if (local && local.version >= TOUR_VERSION) return true;
  if (guest) return false;
  // Just went from guest to member on this device: the tour (with its
  // "criar conta" question) was seen moments ago — keep it on the account.
  const device = readLocal(DEVICE);
  if (device && device.version >= TOUR_VERSION) {
    void markTourSeen(uid, false, device.status);
    return true;
  }
  const fb = getFirebase();
  if (!fb) return false;
  const snap = await withFallback(
    getDoc(doc(fb.db, "users", uid, "preferences", "tour")),
    5000,
    null,
  ).catch(() => null);
  // Offline / slow: don't risk showing it again to someone who saw it.
  if (snap === null) return true;
  if (!snap.exists()) return false;
  const state = snap.data() as TourState;
  try {
    localStorage.setItem(key(uid), JSON.stringify(state));
  } catch {
    // storage unavailable
  }
  return (state.version ?? 0) >= TOUR_VERSION;
}

export async function markTourSeen(
  uid: string,
  guest: boolean,
  status: TourState["status"],
): Promise<void> {
  const state: TourState = { status, at: Date.now(), version: TOUR_VERSION };
  try {
    localStorage.setItem(key(uid), JSON.stringify(state));
    if (guest) localStorage.setItem(key(DEVICE), JSON.stringify(state));
  } catch {
    // storage unavailable
  }
  if (guest) return;
  const fb = getFirebase();
  if (!fb) return;
  await setDoc(doc(fb.db, "users", uid, "preferences", "tour"), state, { merge: true }).catch(
    () => {
      // Saved on this device; the account copy is retried next time.
    },
  );
}

/** "Rever o tour" (Ajustes): the home screen plays it once more. */
const REPLAY_KEY = "bookverse:tour-replay";
export function requestTourReplay() {
  try {
    sessionStorage.setItem(REPLAY_KEY, "1");
  } catch {
    // storage unavailable
  }
}
export function takeTourReplay(): boolean {
  try {
    if (!sessionStorage.getItem(REPLAY_KEY)) return false;
    sessionStorage.removeItem(REPLAY_KEY);
    return true;
  } catch {
    return false;
  }
}
