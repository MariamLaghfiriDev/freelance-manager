/**
 * The signed-in session: a token plus the user it belongs to.
 *
 * It lives in localStorage (read by the axios interceptor) and in a `token`
 * cookie (read by proxy.ts, which runs on the server and cannot
 * see localStorage). Both copies have to be written and cleared together —
 * leaving the cookie behind after a 401 is what made an expired sign-in bounce
 * between /login and /dashboard forever.
 *
 * This module is also the external store behind `useSyncExternalStore` in
 * auth-context, so clearing the session from the axios interceptor updates the
 * React tree too. It deliberately imports nothing: auth-context imports axios,
 * so axios must not import auth-context.
 */
export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  /**
   * What new projects and invoices default to (roadmap 5.4). Optional
   * because a session saved before 5.4 has none until /auth/me refreshes it.
   */
  currency?: string;
}

export interface Session {
  token: string | null;
  user: SessionUser | null;
}

export const EMPTY_SESSION: Session = { token: null, user: null };

const TOKEN_KEY = "token";
const USER_KEY = "user";
const COOKIE_MAX_AGE = 7 * 24 * 3600;

let snapshot: Session | null = null;
const listeners = new Set<() => void>();

function readSession(): Session {
  if (typeof window === "undefined") return EMPTY_SESSION;
  const raw = localStorage.getItem(USER_KEY);
  let user: SessionUser | null = null;
  try {
    user = raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    // A corrupt "user" entry should not break the whole app.
    user = null;
  }
  return { token: localStorage.getItem(TOKEN_KEY), user };
}

/** Same reference until the session actually changes, as the store requires. */
export function getSnapshot(): Session {
  snapshot ??= readSession();
  return snapshot;
}

/** The server has no session, so hydration starts from empty. */
export function getServerSnapshot(): Session {
  return EMPTY_SESSION;
}

export function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function publish(next: Session) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

export function saveSession(token: string, user: SessionUser) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  document.cookie = `${TOKEN_KEY}=${token}; path=/; max-age=${COOKIE_MAX_AGE}`;
  publish({ token, user });
}

/**
 * Replace the stored user only (a refresh from /auth/me, a settings change),
 * for the session that is still current. It never writes the token or the
 * cookie: bringing back a cookie that was cleared would sign someone back in.
 */
export function saveUser(token: string, user: SessionUser) {
  if (typeof window === "undefined") return;
  if (localStorage.getItem(TOKEN_KEY) !== token) return;
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  publish({ token, user });
}

/**
 * Wipe every copy of the session: localStorage, the cookie the proxy
 * reads, and the in-memory store. Used by sign-out and by the 401 handler.
 */
export function clearSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  document.cookie = `${TOKEN_KEY}=; path=/; max-age=0`;
  publish(EMPTY_SESSION);
}
