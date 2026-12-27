"use client";

import { useId, useState } from "react";
import { Logo } from "@/components/Logo";
import { CONTROL_LINE, ErrorText, Label } from "@/components/form-fields";

/**
 * The pieces the sign-in and register pages share (roadmap 4.9).
 *
 * There is no artboard for these two screens, so they are built from the
 * README's parts: the landing page's Logo and type, a `paper` panel
 * (14px radius, 1px rule, 22–26px padding) on the `ledger` page, and the
 * Clients.html form controls — the same ones every other form in the app
 * uses, through form-fields.tsx.
 */
export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  /** The way to the other form, under the card. */
  footer: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col items-center px-4 py-10 sm:justify-center sm:px-8 sm:py-16">
      <div className="w-full max-w-[420px]">
        <div className="mb-7 flex justify-center">
          <Logo className="text-[19px]" />
        </div>
        <section
          aria-labelledby="auth-title"
          className="rounded-[14px] border border-rule bg-paper p-[22px] shadow-[0_24px_48px_-32px_rgba(27,37,80,0.45)] sm:p-[26px]"
        >
          <h1 id="auth-title" className="font-display text-[28px] font-bold leading-tight tracking-tight">
            {title}
          </h1>
          <p className="mt-1.5 text-[15px] text-ink-soft">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </section>
        <p className="mt-6 text-center text-[15px] text-ink-soft">{footer}</p>
      </div>
    </main>
  );
}

/** A link in the auth pages' copy: ink, underlined, a 44px-tall target. */
export const AUTH_LINK =
  "inline-flex min-h-11 items-center font-semibold text-ink underline decoration-rule decoration-2 underline-offset-4 hover:decoration-ink";

type InputProps = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  /** A standing hint under the field, e.g. the password rule. */
  hint?: string;
  autoComplete: string;
  ref?: React.Ref<HTMLInputElement>;
};

function describedBy(...ids: (string | false | undefined)[]) {
  const list = ids.filter(Boolean).join(" ");
  return list || undefined;
}

export function AuthInput({
  label,
  value,
  onChange,
  error,
  hint,
  autoComplete,
  type = "text",
  placeholder,
  ref,
}: InputProps & { type?: "text" | "email"; placeholder?: string }) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const email = type === "email";
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} required>{label}</Label>
      <input
        ref={ref}
        id={id}
        name={autoComplete}
        type={type}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        // Phones should not capitalise or "correct" an address.
        autoCapitalize={email ? "none" : undefined}
        autoCorrect={email ? "off" : undefined}
        spellCheck={email ? false : undefined}
        inputMode={email ? "email" : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(error && errorId, hint && hintId)}
        className={CONTROL_LINE}
      />
      {hint && !error && <p id={hintId} className="text-[13px] text-ink-soft">{hint}</p>}
      {error && <ErrorText id={errorId}>{error}</ErrorText>}
    </div>
  );
}

/**
 * A password field with a "Show password" toggle.
 *
 * The toggle is a real <button> (type="button", so it never submits) whose
 * name stays "Show password" while aria-pressed says whether it is on — the
 * pattern for a toggle button, where changing the name as well would make a
 * screen reader announce the opposite of what happened.
 */
export function PasswordInput({
  label,
  value,
  onChange,
  error,
  hint,
  autoComplete,
  ref,
}: InputProps & { autoComplete: "current-password" | "new-password" }) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const [shown, setShown] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} required>{label}</Label>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          name={autoComplete === "new-password" ? "new-password" : "password"}
          type={shown ? "text" : "password"}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(error && errorId, hint && hintId)}
          className={`${CONTROL_LINE} pr-[52px]`}
        />
        <button
          type="button"
          aria-pressed={shown}
          aria-label="Show password"
          title={shown ? "Hide password" : "Show password"}
          aria-controls={id}
          onClick={() => setShown((s) => !s)}
          className="absolute right-px top-px grid h-11 w-11 place-items-center rounded-[8px] text-ink-soft hover:text-ink"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            {shown && <path d="M4 4l16 16" />}
          </svg>
        </button>
      </div>
      {hint && !error && <p id={hintId} className="text-[13px] text-ink-soft">{hint}</p>}
      {error && <ErrorText id={errorId}>{error}</ErrorText>}
    </div>
  );
}

/**
 * Where the form's own errors go: wrong password, a taken email, the rate
 * limit, an unreachable API.
 *
 * The role="alert" box is always in the page and only its content changes,
 * because a live region that appears together with its text is announced
 * unreliably; one that is already there and gains text is announced every
 * time.
 */
export function FormAlert({ children }: { children?: React.ReactNode }) {
  return (
    <div role="alert" className="empty:hidden whitespace-pre-line rounded-[9px] border border-due/30 bg-due-soft px-3.5 py-3 text-sm text-due">
      {children}
    </div>
  );
}

export function SubmitButton({
  busy,
  idle,
  working,
}: {
  busy: boolean;
  idle: string;
  working: string;
}) {
  return (
    <button
      type="submit"
      disabled={busy}
      aria-disabled={busy}
      className="h-12 w-full rounded-[9px] bg-ink text-[15px] font-semibold text-paper transition-colors hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-70"
    >
      {busy ? working : idle}
    </button>
  );
}
