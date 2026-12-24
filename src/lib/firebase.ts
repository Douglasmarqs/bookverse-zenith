/**
 * Firebase client — singletons for app / auth / firestore.
 *
 * The web `apiKey` is a public identifier (security enforced via Firestore
 * Rules + App Check, not by hiding it). It is injected at build time from
 * the `GOOGLE_API_KEY` secret through `vite.define` (see vite.config.ts).
 */
import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut as fbSignOut,
  GoogleAuthProvider,
  EmailAuthProvider,
  linkWithPopup,
  linkWithCredential,
  updateProfile,
  connectAuthEmulator,
  type Auth,
  type User,
} from "firebase/auth";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  connectFirestoreEmulator,
  type Firestore,
} from "firebase/firestore";
import { connectStorageEmulator, getStorage, type FirebaseStorage } from "firebase/storage";

import { SITE_URL } from "./site";
import { authDomainFor } from "./site-address";

declare const __FIREBASE_API_KEY__: string;

/** Local development only: `VITE_FIREBASE_EMULATORS=1 npm run dev` talks
 * to the Firebase emulators (auth, Firestore, Storage) instead of the real
 * project, so rules and sync can be tested without touching real data. */
const USE_EMULATORS = import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATORS === "1";

const firebaseConfig = {
  apiKey: USE_EMULATORS
    ? "emulator-key"
    : typeof __FIREBASE_API_KEY__ !== "undefined"
      ? __FIREBASE_API_KEY__
      : "",
  authDomain: authDomainFor(typeof window === "undefined" ? undefined : window.location.hostname),
  projectId: "bookverse-8147a",
  storageBucket: "bookverse-8147a.firebasestorage.app",
  messagingSenderId: "444153208139",
  appId: "1:444153208139:web:a00f000f52504bdc3e5cce",
  measurementId: "G-S5PBNDH0CC",
};

let _app: FirebaseApp | null = null;
let _auth: Auth | null = null;
let _db: Firestore | null = null;
let _storage: FirebaseStorage | null = null;

function isBrowser() {
  return typeof window !== "undefined";
}

/** True once the app has a non-empty apiKey — i.e. GOOGLE_API_KEY was set at
 * build time. Use this to show an actionable message instead of letting
 * every auth/Firestore call fail silently one by one. */
export function isFirebaseConfigured(): boolean {
  return !!firebaseConfig.apiKey;
}

/**
 * Masked, non-secret view of the apiKey actually baked into this build.
 * The apiKey is a public identifier (see header comment), so exposing a
 * masked form on-screen carries no security risk — it's purely diagnostic,
 * so build/env-var problems can be confirmed from a screenshot of the
 * running site instead of hopping between Vercel/Google Cloud dashboards.
 */
export function getFirebaseKeyDebugInfo(): {
  present: boolean;
  length: number;
  masked: string;
  hasWhitespace: boolean;
  hasQuotes: boolean;
} {
  const raw = firebaseConfig.apiKey;
  const trimmed = raw.trim();
  return {
    present: !!raw,
    length: raw.length,
    masked: raw ? `${raw.slice(0, 6)}…${raw.slice(-4)}` : "(vazio)",
    hasWhitespace: raw !== trimmed,
    hasQuotes: raw.startsWith('"') || raw.endsWith('"') || raw.startsWith("'") || raw.endsWith("'"),
  };
}

export function getFirebase(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
} | null {
  if (!isBrowser()) return null;
  if (!firebaseConfig.apiKey) {
    console.warn("[firebase] apiKey missing; set GOOGLE_API_KEY secret.");
    return null;
  }
  if (!_app) {
    _app = getApps()[0] ?? initializeApp(firebaseConfig);
    _auth = getAuth(_app);
    // Password and confirmation e-mails, and the pages they open.
    _auth.languageCode = "pt-BR";
    // Durable multi-tab cache keeps library/progress writes queued through a
    // temporary mobile connection loss and flushes them when the device is online.
    try {
      _db = initializeFirestore(_app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      });
    } catch (error) {
      console.warn("[firebase] persistent cache unavailable; using memory cache", error);
      _db = getFirestore(_app);
    }
    _storage = getStorage(_app);
    if (USE_EMULATORS) {
      connectAuthEmulator(_auth, "http://127.0.0.1:9099", { disableWarnings: true });
      connectFirestoreEmulator(_db, "127.0.0.1", 8080);
      connectStorageEmulator(_storage, "127.0.0.1", 9199);
    }
  }
  return { app: _app!, auth: _auth!, db: _db!, storage: _storage! };
}

/** Ensures a signed-in user (anonymous by default) and resolves with the user. */
export function ensureUser(): Promise<User | null> {
  const fb = getFirebase();
  if (!fb) return Promise.resolve(null);
  const { auth } = fb;
  return new Promise((resolve) => {
    if (auth.currentUser) return resolve(auth.currentUser);
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) {
        unsub();
        resolve(u);
      }
    });
    signInAnonymously(auth).catch((err) => {
      console.warn("[firebase] anonymous sign-in failed", err);
      unsub();
      resolve(null);
    });
  });
}

/** Same as `ensureUser`, but rejects with the real Firebase error instead
 * of silently resolving null — use this where the caller needs to show a
 * specific diagnostic (e.g. "Anonymous sign-in disabled in console")
 * rather than a generic fallback message. */
export function ensureUserOrThrow(): Promise<User> {
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase não está configurado neste ambiente.");
  const { auth } = fb;
  return new Promise((resolve, reject) => {
    if (auth.currentUser) return resolve(auth.currentUser);
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) {
        unsub();
        resolve(u);
      }
    });
    signInAnonymously(auth).catch((err) => {
      unsub();
      reject(err);
    });
  });
}

/** Subscribe to auth state changes. */
/**
 * The signed-in (non-anonymous) user Firebase already knows about, or null
 * while auth is still restoring the session. Lets guarded pages render
 * their content on the first frame instead of flashing a spinner.
 */
export function knownSignedInUser(): User | null {
  const u = getFirebase()?.auth.currentUser ?? null;
  return u && !u.isAnonymous ? u : null;
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(fb.auth, cb);
}

/**
 * Sign in with Google. If the current user is anonymous, links the Google
 * credential to preserve uid and progress. Falls back to plain sign-in when
 * the Google account is already linked to another user.
 */
export async function signInWithGoogle(): Promise<User> {
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase not initialized");
  const provider = new GoogleAuthProvider();
  const current = fb.auth.currentUser;
  if (current?.isAnonymous) {
    try {
      const cred = await linkWithPopup(current, provider);
      return cred.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === "auth/credential-already-in-use" || code === "auth/email-already-in-use") {
        // Existing account owns this Google identity — sign in normally.
        const cred = await signInWithPopup(fb.auth, provider);
        return cred.user;
      }
      throw err;
    }
  }
  const cred = await signInWithPopup(fb.auth, provider);
  return cred.user;
}

/**
 * Sign in with email/password. If anonymous, tries to link credentials to
 * preserve uid; falls back to normal sign-in when the account already exists.
 */
export async function signInWithEmail(email: string, password: string): Promise<User> {
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase not initialized");
  const current = fb.auth.currentUser;
  if (current?.isAnonymous) {
    const credential = EmailAuthProvider.credential(email, password);
    try {
      const cred = await linkWithCredential(current, credential);
      return cred.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === "auth/credential-already-in-use" || code === "auth/email-already-in-use") {
        const cred = await signInWithEmailAndPassword(fb.auth, email, password);
        return cred.user;
      }
      throw err;
    }
  }
  const cred = await signInWithEmailAndPassword(fb.auth, email, password);
  return cred.user;
}

/**
 * Sign up with email/password. Upgrades an anonymous account by linking the
 * new credential; keeps existing uid and Firestore data.
 */
export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string,
): Promise<User> {
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase not initialized");
  const current = fb.auth.currentUser;
  let user: User;
  if (current?.isAnonymous) {
    const credential = EmailAuthProvider.credential(email, password);
    const cred = await linkWithCredential(current, credential);
    user = cred.user;
  } else {
    const cred = await createUserWithEmailAndPassword(fb.auth, email, password);
    user = cred.user;
  }
  if (displayName && displayName.trim()) {
    await updateProfile(user, { displayName: displayName.trim() });
  }
  return user;
}

export async function signOut(): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  await fbSignOut(fb.auth);
}

/** Sends a "reset your password" email via Firebase Auth. */
export async function resetPassword(email: string): Promise<void> {
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase not initialized");
  // Where "Continuar" leads once the new password is saved.
  await sendPasswordResetEmail(fb.auth, email, { url: `${SITE_URL}/auth` });
}

/** "password" | "google.com" | null (no provider data, e.g. anonymous). */
export function getPrimaryProvider(user: User): string | null {
  return user.providerData[0]?.providerId ?? null;
}

export async function updateDisplayName(name: string): Promise<void> {
  const fb = getFirebase();
  if (!fb?.auth.currentUser) throw new Error("Você precisa estar logado.");
  await updateProfile(fb.auth.currentUser, { displayName: name.trim() });
}
