"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { routes } from "@/config/routes";
import { api, refreshSession, setAccessToken } from "@/lib/api";
import { clearQueries } from "@/lib/query";

export interface User {
  id: string;
  email: string;
  displayName: string;
}

interface AuthResponse {
  user: User;
  tokens: { accessToken: string };
}

interface Session {
  /** `undefined` while the session is being restored, `null` when signed out. */
  user: User | null | undefined;
  signIn: (path: "login" | "register", body: object) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  // Restore the session from the httpOnly refresh cookie (the access token is memory-only).
  useEffect(() => {
    void refreshSession()
      .then((ok) => (ok ? api<User>("/users/me") : null))
      .then(setUser, () => setUser(null));
  }, []);

  const signIn = useCallback<Session["signIn"]>(async (path, body) => {
    const result = await api<AuthResponse>(`/auth/${path}`, { body });
    setAccessToken(result.tokens.accessToken);
    setUser(result.user);
  }, []);

  const signOut = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    setAccessToken(null);
    await clearQueries(); // nothing of the previous user stays in memory
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, signIn, signOut }), [user, signIn, signOut]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = use(SessionContext);
  if (!session) throw new Error("useSession must be used inside <SessionProvider>");
  return session;
}

/** The signed-in user. Only call beneath <RequireSession>. */
export function useUser(): User {
  const { user } = useSession();
  if (!user) throw new Error("useUser must be used inside <RequireSession>");
  return user;
}

/**
 * Renders children only for a signed-in user; otherwise sends the visitor to the login
 * page and back afterwards. A convenience, not a security boundary: the API authorizes
 * every request.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (user === null) {
      const next = encodeURIComponent(location.pathname);
      router.replace(`${routes.login}?next=${next}` as typeof routes.login);
    }
  }, [user, router]);

  return user ? children : null;
}
