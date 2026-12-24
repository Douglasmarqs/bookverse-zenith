/**
 * Moving the app to its own domain without breaking the old address.
 * Everything here is idle while SITE_URL is still the original address.
 * Taking readers from one to the other is in address-move.ts.
 */
import { LEGACY_HOST, SITE_URL } from "./site";

export const FIREBASE_AUTH_HOST = "bookverse-8147a.firebaseapp.com";

const hostOf = (siteUrl: string) => new URL(siteUrl).hostname;

/**
 * The domain Google shows in its sign-in window ("Continuar para …"). On our
 * own domain sign-in goes through it (server/firebase-auth-proxy.ts);
 * the old address, previews and localhost keep Firebase's own domain.
 */
export function authDomainFor(hostname: string | undefined, siteUrl = SITE_URL): string {
  const own = hostOf(siteUrl);
  return own !== LEGACY_HOST && hostname === own ? own : FIREBASE_AUTH_HOST;
}
