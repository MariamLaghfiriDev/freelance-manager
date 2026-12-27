import { NextRequest, NextResponse } from "next/server";
import { AFTER_SIGN_IN, safeNext } from "./lib/next-path";

/** Pages that must never ask for a sign-in: the landing page and the forms. */
const PUBLIC_PATHS = ["/", "/login", "/register"];

/** Of those, the ones a signed-in visitor has no reason to see. */
const AUTH_PATHS = ["/login", "/register"];

const matches = (pathname: string, paths: string[]) =>
  paths.some((p) => pathname === p || (p !== "/" && pathname.startsWith(p + "/")));

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Only the cookie is visible here — the proxy runs on the server (this is
  // Next 16's name for middleware), so it cannot read the localStorage copy.
  const token = request.cookies.get("token")?.value;

  if (!token && !matches(pathname, PUBLIC_PATHS)) {
    // Remember the page asked for, so signing in can go back to it
    // (roadmap 4.9). The form checks it again with safeNext() before using
    // it: this end only ever writes a path of this app, but the address bar
    // lets anyone write anything.
    const login = new URL("/login", request.url);
    const wanted = safeNext(`${pathname}${request.nextUrl.search}`);
    if (wanted !== AFTER_SIGN_IN) login.searchParams.set("next", wanted);
    return NextResponse.redirect(login);
  }

  // With a token, /login and /register would only offer a second sign-in.
  // The 401 handler clears the cookie before it sends an expired session
  // here, so a stale token can't make this bounce back and forth.
  if (token && matches(pathname, AUTH_PATHS)) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public).*)"],
};
