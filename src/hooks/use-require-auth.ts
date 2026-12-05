/**
 * Client-side auth guard. Redirects to /auth when the current user is not
 * signed in (anonymous users are treated as unauthenticated).
 */
import { useEffect, useRef, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import type { User } from "firebase/auth";
import { knownSignedInUser, subscribeAuth } from "@/lib/firebase";

export type AuthGuardState = "loading" | "authenticated" | "unauthenticated";

export function useRequireAuth(): {
  state: AuthGuardState;
  user: User | null;
  /** The page had to wait for auth (cold start): give its content an entrance. */
  waited: boolean;
} {
  const navigate = useNavigate();
  const href = useRouterState({ select: (s) => s.location.href });
  // The page that asked for sign-in, captured once. Reading it through a ref
  // keeps the auth subscription from re-running (and re-redirecting) while
  // the router is already on its way to /auth — which previously nested
  // `?redirect=/auth?redirect=…` dozens of times.
  const originRef = useRef(href);
  const redirectedRef = useRef(false);
  // Moving between pages the session is already known: start authenticated
  // so the page appears with its entrance instead of spinner → content.
  const [user, setUser] = useState<User | null>(knownSignedInUser);
  const [state, setState] = useState<AuthGuardState>(() => (user ? "authenticated" : "loading"));

  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      if (u && !u.isAnonymous) {
        redirectedRef.current = false;
        setUser(u);
        setState("authenticated");
        return;
      }
      setUser(null);
      setState("unauthenticated");
      if (redirectedRef.current) return;
      const origin = originRef.current;
      if (origin.startsWith("/auth")) return;
      redirectedRef.current = true;
      navigate({ to: "/auth", search: { redirect: origin }, replace: true, viewTransition: false });
    });
    return unsub;
  }, [navigate]);

  const waited = useRef(state === "loading").current;
  return { state, user, waited };
}
