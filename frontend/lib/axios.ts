import axios from "axios";
import { clearSession } from "./session";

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

    if (status === 401 && typeof window !== "undefined") {
      // A wrong password must show its message, not reload the page.
      if (!isAuthRequest(error.config?.url)) {
        // Clear localStorage AND the cookie the middleware reads. Clearing
        // only localStorage left the stale cookie in place, so /login was
        // redirected straight back to /dashboard — an endless loop.
        clearSession();
        const { pathname } = window.location;
        if (!PUBLIC_PATHS.includes(pathname)) {
          window.location.href = "/login";
        }
      }
    }

    return Promise.reject(error);
  }
);

export default api;
