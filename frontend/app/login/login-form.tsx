"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiErrorMessage } from "@/lib/api-error";
import { currentPasswordError, emailError } from "@/lib/auth-rules";
import { withNext } from "@/lib/next-path";
import {
  AUTH_LINK,
  AuthCard,
  AuthInput,
  FormAlert,
  PasswordInput,
  SubmitButton,
} from "@/components/auth";

type Errors = { email?: string; password?: string };

function check(email: string, password: string): Errors {
  return { email: emailError(email), password: currentPasswordError(password) };
}

/** `next` has already been through safeNext() on the server. */
export function LoginForm({ next }: { next: string }) {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  // After the first try, a field's message follows what is typed, so it
  // goes away as soon as the field is fixed.
  const [tried, setTried] = useState(false);
  const [alert, setAlert] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  function change(field: keyof Errors, value: string) {
    const nextEmail = field === "email" ? value : email;
    const nextPassword = field === "password" ? value : password;
    if (field === "email") setEmail(value);
    else setPassword(value);
    if (tried) setErrors(check(nextEmail, nextPassword));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setTried(true);
    const found = check(email, password);
    setErrors(found);
    if (found.email) return emailRef.current?.focus();
    if (found.password) return passwordRef.current?.focus();

    setBusy(true);
    setAlert("");
    try {
      await login(email.trim(), password);
      // replace, not push: Back should not lead to the form again.
      router.replace(next);
    } catch (err) {
      // The API says "Invalid credentials"; a 429 or an unreachable API get
      // their own message instead of blaming the password.
      setAlert(apiErrorMessage(err, "Invalid email or password"));
      setBusy(false);
    }
    // On success the button stays on "Signing in…" until the next page is up.
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Welcome back. Pick up where you left off."
      footer={
        <>
          New here?{" "}
          <Link href={withNext("/register", next)} className={AUTH_LINK}>
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <FormAlert>{alert}</FormAlert>
        <AuthInput
          ref={emailRef}
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(v) => change("email", v)}
          error={errors.email}
        />
        <PasswordInput
          ref={passwordRef}
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(v) => change("password", v)}
          error={errors.password}
        />
        <SubmitButton busy={busy} idle="Sign in" working="Signing in…" />
      </form>
    </AuthCard>
  );
}
