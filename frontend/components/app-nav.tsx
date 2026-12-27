"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Logo } from "@/components/Logo";
import { PAGE_WIDTH } from "@/components/page-width";
import { NAV, isCurrent } from "@/components/nav-items";
import { useAuth } from "@/lib/auth-context";

/** "Mariam Laghfiri" -> "ML", for the avatar in the top bar. */
function initials(fullName: string | undefined) {
  if (!fullName) return "";
  return fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function SignOutButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  const { logout } = useAuth();

  return (
    <button
      type="button"
      onClick={() => {
        logout();
        router.push("/login");
      }}
      className={`shrink-0 whitespace-nowrap rounded-[9px] border border-rule bg-paper px-3 text-sm font-semibold text-ink-soft transition-colors hover:text-ink ${className}`}
    >
      Sign out
    </button>
  );
}

/**
 * The app's top bar.
 *
 * From `md` up it carries the whole navigation (Dashboard.html). Below `md`
 * it shrinks to a slim logo + Sign out strip, because the four links move to
 * the tab bar at the bottom of the screen (ProjectMobile.html), which is
 * easier to reach with a thumb.
 */
export function TopBar() {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <header className="border-b border-rule bg-paper print:hidden">
      {/* Phones: just the brand and a way out. */}
      <div className={`${PAGE_WIDTH} flex items-center justify-between gap-3 py-2.5 md:hidden`}>
        <Logo className="text-base" />
        <div className="flex shrink-0 items-center gap-1">
          <Link
            href="/settings"
            aria-current={isCurrent(pathname, "/settings") ? "page" : undefined}
            className="inline-flex h-11 items-center whitespace-nowrap rounded-[9px] px-2.5 text-sm font-semibold text-ink-soft transition-colors hover:text-ink aria-[current=page]:text-ink"
          >
            Settings
          </Link>
          <SignOutButton className="h-11" />
        </div>
      </div>

      {/* md and up: logo, the four sections, who is signed in. */}
      <div className={`${PAGE_WIDTH} hidden flex-wrap items-center gap-8 md:flex`}>
        <Logo className="py-4" />

        <nav aria-label="App" className="flex flex-1 gap-1 text-[15px]">
          {NAV.map(({ href, label }) => {
            const current = isCurrent(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? "page" : undefined}
                className={
                  current
                    ? "border-b-2 border-ink px-3 pt-5 pb-[18px] font-semibold text-ink"
                    : "px-3 pt-5 pb-[18px] text-ink-soft transition-colors hover:text-ink"
                }
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 text-sm">
          {/* Who is signed in is also the way to their settings (5.4). */}
          <Link
            href="/settings"
            aria-current={isCurrent(pathname, "/settings") ? "page" : undefined}
            className="flex items-center gap-2.5 rounded-[9px] py-1 pr-2 hover:underline aria-[current=page]:font-semibold"
          >
            <span
              aria-hidden="true"
              className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-ink text-[13px] font-bold text-paper"
            >
              {initials(user?.fullName)}
            </span>
            <span className="hidden max-w-40 truncate lg:inline">
              {user?.fullName}
            </span>
            <span className="sr-only lg:hidden">Settings</span>
            <span className="sr-only max-lg:hidden">, settings</span>
          </Link>
          <SignOutButton className="h-10" />
        </div>
      </div>
    </header>
  );
}

/**
 * The phone tab bar: the same four sections, fixed to the bottom of the
 * screen. Each tab is at least 44px tall, with the extra bottom padding the
 * design uses to clear the home indicator.
 */
export function BottomTabs() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="App"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-rule bg-paper pt-1.5 pb-[18px] md:hidden print:hidden"
    >
      {NAV.map(({ href, label, icon: TabIcon }) => {
        const current = isCurrent(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={`flex min-h-11 flex-col items-center justify-center gap-[3px] py-2 text-xs ${
              current ? "font-bold text-ink" : "text-ink-soft"
            }`}
          >
            <TabIcon />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
