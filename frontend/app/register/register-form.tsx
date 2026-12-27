"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AxiosError } from "axios";
import { useAuth } from "@/lib/auth-context";
import { apiErrorMessage } from "@/lib/api-error";
import { emailError, nameError, newPasswordError, PASSWORD_MIN } from "@/lib/auth-rules";
import { withNext } from "@/lib/next-path";
import {
  AUTH_LINK,
  AuthCard,
  AuthInput,
  FormAlert,
  PasswordInput,
  SubmitButton,
} from "@/components/auth";

type Values = { fullName: string; email: string; password: string };
type Errors = Partial<Record<keyof Values, string>>;

/** The RegisterDto rules, field by field (lib/auth-rules.ts). */
function check(v: Values): Errors {
  return {
    fullName: nameError(v.fullName),
    email: emailError(v.email),
    password: newPasswordError(v.password),
  };
}

const ORDER: (keyof Values)[] = ["fullName", "email", "password"];

/** `next` has already been through safeNext() on the server. */
export function RegisterForm({ next }: { next: string }) {
  const { register } = useAuth();
  const router = useRouter();
  const [values, setValues] = useState<Values>({ fullName: "", email: "", password: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  // A 409 is worth more than a line of text: it says to sign in instead.
  const [alert, setAlert] = useState<"taken" | string>("");
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  function change(field: keyof Values, value: string) {
    const updated = { ...values, [field]: value };
    setValues(updated);
    if (tried) setErrors(check(updated));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setTried(true);
    const found = check(values);
    setErrors(found);
    const first = ORDER.find((f) => found[f]);
    if (first) {
      const refs = { fullName: nameRef, email: emailRef, password: passwordRef };
      refs[first].current?.focus();
      return;
    }

    setBusy(true);
    setAlert("");
    try {
      await register(values.fullName.trim(), values.email.trim(), values.password);
      toast.success("Account created! Please sign in.");
      router.push(withNext("/login", next));
    } catch (err) {
      setBusy(false);
      if ((err as AxiosError).response?.status === 409) {
        setAlert("taken");
        return;
      }
      // The API says what is actually wrong, one broken rule per line; a 429
      // or an unreachable API get their own message.
      setAlert(apiErrorMessage(err, "Could not create the account. Please try again."));
    }
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Clients, projects and invoices in one place. Free to start."
      footer={
        <>
          Already have an account?{" "}
          <Link href={withNext("/login", next)} className={AUTH_LINK}>
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <FormAlert>
          {alert === "taken" ? (
            <>
              An account with this email already exists.{" "}
              <Link href={withNext("/login", next)} className="font-semibold underline underline-offset-2">
                Sign in
              </Link>
            </>
          ) : (
            alert
          )}
        </FormAlert>
        <AuthInput
          ref={nameRef}
          label="Full name"
          autoComplete="name"
          placeholder="Salma Bennani"
          value={values.fullName}
          onChange={(v) => change("fullName", v)}
          error={errors.fullName}
        />
        <AuthInput
          ref={emailRef}
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={values.email}
          onChange={(v) => change("email", v)}
          error={errors.email}
        />
        <PasswordInput
          ref={passwordRef}
          label="Password"
          autoComplete="new-password"
          hint={`At least ${PASSWORD_MIN} characters.`}
          value={values.password}
          onChange={(v) => change("password", v)}
          error={errors.password}
        />
        <SubmitButton busy={busy} idle="Create account" working="Creating account…" />
      </form>
    </AuthCard>
  );
}
