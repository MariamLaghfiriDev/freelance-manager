"use client";

import {
  createContext,
  useContext,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from "react";
import api from "./axios";
import {
  clearSession,
  getServerSnapshot,
  getSnapshot,
  saveSession,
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

  // Same clearing path as the 401 handler, so sign-out can't leave the cookie
  // behind and send the middleware bouncing back to /dashboard.
  const logout = useCallback(() => {
    clearSession();
  }, []);

  const value = useMemo(
    () => ({ token, user, login, register, logout }),
    [token, user, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
