/**
 * Lumi's daily reminder as a real push: it arrives with the app closed.
 *
 *   browser ── getToken (FCM, our own /sw.js) ──► pushReminders/{uid}
 *                                                  { hour, tz, tokens }
 *   Cloud Function `sendReadingReminders` (every hour) ──► FCM ──► sw.js
 *     "push" event ──► notification (only if you haven't read that day)
 *
 * Needs the project's Web Push certificate (VAPID public key) in
 * VITE_FIREBASE_VAPID_KEY; without it the app keeps the in-app reminder
 * (reading-reminder.ts) and says so in Ajustes.
 */
import {
  arrayRemove,
  arrayUnion,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import { getFirebase } from "./firebase";

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
const TOKEN_KEY = "bookverse:push-token";

export interface ReminderPrefs {
  enabled: boolean;
  /** Local hour of the day (0–23) in `tz`. */
  hour: number;
  tz: string;
}

export const DEFAULT_REMINDER_HOUR = 21;

export type PushSupport = "ok" | "no-key" | "install-first" | "unsupported";

function isIos() {
  return /iP(hone|ad|od)/.test(navigator.userAgent) && !("MSStream" in window);
}

function isStandalone() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Can this browser get a reminder with the app closed? */
export async function pushSupport(): Promise<PushSupport> {
  if (typeof window === "undefined") return "unsupported";
  if (!("serviceWorker" in navigator) || !("Notification" in window)) {
    // iPhone/iPad Safari only offers Web Push to installed apps.
    return isIos() && !isStandalone() ? "install-first" : "unsupported";
  }
  if (!("PushManager" in window))
    return isIos() && !isStandalone() ? "install-first" : "unsupported";
  if (!VAPID_KEY) return "no-key";
  try {
    const { isSupported } = await import("firebase/messaging");
    return (await isSupported()) ? "ok" : "unsupported";
  } catch {
    return "unsupported";
  }
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  } catch {
    return "America/Sao_Paulo";
  }
}

/**
 * Turns the daily push on for this device. Call it from a tap: the
 * permission prompt only shows for a user gesture.
 */
export async function enablePushReminder(
  uid: string,
  hour = DEFAULT_REMINDER_HOUR,
): Promise<"ok" | "denied" | "unsupported" | "error"> {
  const fb = getFirebase();
  if (!fb || (await pushSupport()) !== "ok") return "unsupported";
  const permission =
    Notification.permission === "default"
      ? await Notification.requestPermission().catch(() => "denied" as const)
      : Notification.permission;
  if (permission !== "granted") return "denied";
  try {
    const { getMessaging, getToken } = await import("firebase/messaging");
    const token = await getToken(getMessaging(fb.app), {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: await registration(),
    });
    if (!token) return "error";
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      // storage unavailable
    }
    await setDoc(
      doc(fb.db, "pushReminders", uid),
      {
        uid,
        enabled: true,
        hour: Math.max(0, Math.min(23, Math.round(hour))),
        tz: timeZone(),
        tokens: arrayUnion(token),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    return "ok";
  } catch (err) {
    console.warn("[push] enable failed", err);
    return "error";
  }
}

/** Stops the push on this device (the others keep theirs). */
export async function disablePushReminder(uid: string): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  let token: string | null = null;
  try {
    token = localStorage.getItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage unavailable
  }
  await setDoc(
    doc(fb.db, "pushReminders", uid),
    {
      uid,
      enabled: false,
      ...(token ? { tokens: arrayRemove(token) } : {}),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  try {
    const { getMessaging, deleteToken } = await import("firebase/messaging");
    await deleteToken(getMessaging(fb.app));
  } catch {
    // nothing registered here
  }
}

export async function setReminderHour(uid: string, hour: number): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  await setDoc(
    doc(fb.db, "pushReminders", uid),
    {
      uid,
      hour: Math.max(0, Math.min(23, Math.round(hour))),
      tz: timeZone(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

/** Whether this very device is the one receiving the push. */
export function pushOnThisDevice(): boolean {
  try {
    return !!localStorage.getItem(TOKEN_KEY);
  } catch {
    return false;
  }
}

export function subscribeReminderPrefs(
  uid: string,
  cb: (prefs: ReminderPrefs | null) => void,
): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb(null);
    return () => {};
  }
  return onSnapshot(
    doc(fb.db, "pushReminders", uid),
    (snap) => {
      const d = snap.data();
      cb(
        d
          ? {
              enabled: !!d.enabled,
              hour: typeof d.hour === "number" ? d.hour : DEFAULT_REMINDER_HOUR,
              tz: typeof d.tz === "string" ? d.tz : timeZone(),
            }
          : null,
      );
    },
    () => cb(null),
  );
}
