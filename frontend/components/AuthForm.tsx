"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Logo } from "./Logo";
import { api, ApiError, session, type SessionUser } from "@/lib/api";

type Mode = "login" | "register";

const copy = {
  login: {
    title: "Sign in",
    submit: "Sign in",
    busy: "Signing in…",
    alt: "New here?",
    altLink: "Create an account",
    altHref: "/register",
  },
  register: {
    title: "Create your account",
    submit: "Create account",
    busy: "Creating account…",
    alt: "Already have an account?",
    altLink: "Sign in",
    altHref: "/login",
  },
};

const input =
  "mt-1.5 block w-full rounded-lg border border-rule bg-paper px-3.5 py-2.5 text-base text-ink placeholder:text-ink-soft/60 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/15";

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const t = copy[mode];
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const form = new FormData(e.currentTarget);
    try {
      const res = await api<{ token: string; user: SessionUser }>(`/auth/${mode}`, {
        method: "POST",
        json: Object.fromEntries(form.entries()),
      });
      session.save(res.token, res.user);
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "That email and password don't match. Check them and try again."
          : err instanceof Error
            ? err.message
            : "Something went wrong. Try again.",
      );
      setBusy(false);
    }
  }

  return (
    <main className="flex flex-1 flex-col items-center px-5 py-10">
      <Logo />
      <div className="mt-10 w-full max-w-sm rounded-xl border border-rule bg-paper p-7 shadow-[0_18px_40px_-28px_rgba(27,37,80,0.45)] sm:p-8">
        <h1 className="font-display text-2xl font-bold tracking-tight">{t.title}</h1>
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate={false}>
          {mode === "register" && (
            <label className="block text-sm font-medium">
              Full name
              <input name="fullName" required autoComplete="name" className={input} />
            </label>
          )}
          <label className="block text-sm font-medium">
            Email
            <input name="email" type="email" required autoComplete="email" className={input} />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              name="password"
              type="password"
              required
              minLength={mode === "register" ? 8 : undefined}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              className={input}
            />
            {mode === "register" && (
              <span className="mt-1 block text-xs font-normal text-ink-soft">At least 8 characters.</span>
            )}
          </label>

          {error && (
            <p role="alert" className="rounded-lg bg-due-soft px-3.5 py-2.5 text-sm text-due">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-ink px-4 py-3 font-medium text-paper hover:bg-ink/90 disabled:opacity-60"
          >
            {busy ? t.busy : t.submit}
          </button>
        </form>
      </div>
      <p className="mt-6 text-sm text-ink-soft">
        {t.alt}{" "}
        <Link href={t.altHref} className="font-medium text-ink underline underline-offset-4">
          {t.altLink}
        </Link>
      </p>
    </main>
  );
}
