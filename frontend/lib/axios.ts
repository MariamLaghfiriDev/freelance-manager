import axios from "axios";
import { showApiError } from "./api-error";
import { clearSession } from "./session";
import { safeNext, withNext } from "./next-path";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001",
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("token") : null;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** Sign-in and sign-up answer 401/4xx on their own merits; the form shows it. */
function isAuthRequest(url: string | undefined) {
  return /\/auth\/(login|register)\/?$/.test(url ?? "");
}

const PUBLIC_PATHS = ["/login", "/register"];

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status;

    // The two failures no page can phrase for itself: the rate limit, and an
    // API that never answered. Everything else carries the API's own message,
    // which each page shows through showApiError().
    // The sign-in and register forms say these in their own role="alert"
    // box (roadmap 4.9), so a toast there would only repeat it.
    const unreachable = !error.response && error.code !== "ERR_CANCELED";
    const authForm = isAuthRequest(error.config?.url);
    if (typeof window !== "undefined" && !authForm && (status === 429 || unreachable)) {
      showApiError(error);
    }

    if (status === 401 && typeof window !== "undefined") {
      // A wrong password must show its message, not reload the page.
      if (!authForm) {
        // Clear localStorage AND the cookie the proxy reads. Clearing
        // only localStorage left the stale cookie in place, so /login was
        // redirected straight back to /dashboard — an endless loop.
        clearSession();
        // Signing in again picks up where the session ran out (4.9).
        const { pathname, search } = window.location;
        if (!PUBLIC_PATHS.includes(pathname)) {
          window.location.href = withNext("/login", safeNext(pathname + search));
        }
      }
    }

    return Promise.reject(error);
  }
);

export default api;
