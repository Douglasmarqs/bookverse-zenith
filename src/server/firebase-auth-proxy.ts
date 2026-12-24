/**
 * Serves Firebase's sign-in pages from our own domain, so Google's window
 * shows it instead of the technical firebaseapp.com address. Only these
 * paths, only reads, always the same destination.
 */
import { FIREBASE_AUTH_HOST } from "../lib/site-address";

const isSignInPath = (path: string) =>
  path.startsWith("/__/auth/") || path === "/__/firebase/init.json";

export async function proxyFirebaseAuth(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (!isSignInPath(url.pathname)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const upstream = await fetcher(`https://${FIREBASE_AUTH_HOST}${url.pathname}${url.search}`, {
    method: request.method,
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  // Only what the page needs: fetch already decompressed the body, so the
  // original length and encoding would be wrong.
  const headers = new Headers({ "x-robots-tag": "noindex, nofollow" });
  for (const name of ["content-type", "cache-control", "location"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
