"use client";

import {
  createContext,
  useContext,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from "react";
import api from "./axios";

interface User {
  id: string;
  email: string;
  fullName: string;
}

interface Session {
  token: string | null;
  user: User | null;
}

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

/**
 * The session lives in localStorage, which is an external store: the server
 * cannot see it. Reading it while computing initial state made the first
 * client render disagree with the server HTML (a hydration mismatch), so it is
 * read through `useSyncExternalStore` instead — the server snapshot is empty
 * and React re-reads the real one straight after hydration.
 */
const EMPTY_SESSION: Session = { token: null, user: null };

let snapshot: Session | null = null;
const listeners = new Set<() => void>();

function readSession(): Session {
  if (typeof window === "undefined") return EMPTY_SESSION;
  const raw = localStorage.getItem("user");
  let user: User | null = null;
  try {
    user = raw ? (JSON.parse(raw) as User) : null;
  } catch {
    // A corrupt "user" entry should not break the whole app.
    user = null;
  }
  return { token: localStorage.getItem("token"), user };
}

// Must return the same reference until the session actually changes.
function getSnapshot(): Session {
  snapshot ??= readSession();
  return snapshot;
}

function getServerSnapshot(): Session {
  return EMPTY_SESSION;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function setSession(next: Session) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: User }>("/auth/login", {
      email,
      password,
    });
    const { token: newToken, user: newUser } = res.data;
    localStorage.setItem("token", newToken);
    localStorage.setItem("user", JSON.stringify(newUser));
    document.cookie = `token=${newToken}; path=/; max-age=${7 * 24 * 3600}`;
    setSession({ token: newToken, user: newUser });
  }, []);

  const register = useCallback(
    async (fullName: string, email: string, password: string) => {
      await api.post("/auth/register", { fullName, email, password });
    },
    []
  );

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    document.cookie = "token=; path=/; max-age=0";
    setSession(EMPTY_SESSION);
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
