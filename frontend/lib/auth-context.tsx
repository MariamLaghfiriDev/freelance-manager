"use client";

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import api from "./axios";
import { DEFAULT_CURRENCY } from "./currency";
import {
  clearSession,
  getServerSnapshot,
  getSnapshot,
  saveSession,
  saveUser,
  subscribe,
  type Session,
  type SessionUser,
} from "./session";

interface AuthContextValue extends Session {
  login: (email: string, password: string) => Promise<void>;
  register: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<void>;
  logout: () => void;
  /** The account's currency setting: the default for new projects and invoices. */
  currency: string;
  /** Store what PATCH /users/me answered, and its new token if it sent one. */
  updateUser: (user: SessionUser, token?: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // The session is an external store (localStorage + cookie), which the server
  // cannot see. Reading it while computing initial state would make the first
  // client render disagree with the server HTML.
  const { token, user } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: SessionUser }>(
      "/auth/login",
      { email, password }
    );
    saveSession(res.data.token, res.data.user);
  }, []);

  const register = useCallback(
    async (fullName: string, email: string, password: string) => {
      await api.post("/auth/register", { fullName, email, password });
    },
    []
  );

  // The stored user is whatever the last sign-in returned. Read it again
  // once per token, so a setting changed elsewhere (or a session saved
  // before the currency existed) catches up. A stale token gets the 401
  // handler, as on any other request.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .get<SessionUser>("/auth/me")
      .then((res) => {
        if (!cancelled) saveUser(token, res.data);
      })
      .catch(() => {
        // Offline or signed out meanwhile: keep what is stored.
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // A new token (after a password change) is a new session: write it
  // everywhere. Otherwise only the user changes.
  const updateUser = useCallback(
    (next: SessionUser, nextToken?: string) => {
      if (nextToken) saveSession(nextToken, next);
      else if (token) saveUser(token, next);
    },
    [token]
  );

  // Same clearing path as the 401 handler, so sign-out can't leave the cookie
  // behind and send the proxy bouncing back to /dashboard.
  const logout = useCallback(() => {
    clearSession();
  }, []);

  const currency = user?.currency ?? DEFAULT_CURRENCY;

  const value = useMemo(
    () => ({ token, user, login, register, logout, currency, updateUser }),
    [token, user, login, register, logout, currency, updateUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
