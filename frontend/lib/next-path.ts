/**
 * Where to go after signing in (roadmap 4.9).
 *
 * proxy.ts sends a signed-out visitor to `/login?next=<the page they asked
 * for>`, and the sign-in form goes back there once it succeeds. `next` comes
 * from the address bar, so anyone can write anything in it: an unchecked
 * value would turn this app into an open redirect
 * (`/login?next=https://evil.example` signing you in and handing you over).
 *
 * Only a path inside this app is accepted. Everything else — another site,
 * a protocol-relative `//host`, a backslash that browsers read as a slash,
 * control characters, the auth pages themselves — falls back to the
 * dashboard.
 */
export const AFTER_SIGN_IN = "/dashboard";

/** Pages that would only offer a second sign-in. */
const AUTH_PAGES = ["/login", "/register"];

/** Any origin will do: it only has to be one nobody can type into `next`. */
const SELF = "http://self.invalid";

export function safeNext(raw: unknown): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) {
    return AFTER_SIGN_IN;
  }
  // A path, and only a path: "/x" yes; "//host", "/\host", "https:", "x" no.
  if (!value.startsWith("/") || value.startsWith("//")) return AFTER_SIGN_IN;
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return AFTER_SIGN_IN;

  let url: URL;
  try {
    url = new URL(value, SELF);
  } catch {
    return AFTER_SIGN_IN;
  }
  // Belt and braces: whatever the string looked like, the browser must
  // resolve it to this app.
  if (url.origin !== SELF) return AFTER_SIGN_IN;
  if (AUTH_PAGES.some((p) => url.pathname === p || url.pathname.startsWith(p + "/"))) {
    return AFTER_SIGN_IN;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * `/login` or `/register` carrying `next` along, so following "Create an
 * account" from a redirected sign-in still lands on the page asked for.
 * The default destination is left out to keep the address short.
 */
export function withNext(path: "/login" | "/register", next: string): string {
  return next === AFTER_SIGN_IN ? path : `${path}?next=${encodeURIComponent(next)}`;
}
