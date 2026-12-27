"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { useAuth } from "@/lib/auth-context";
import { CURRENCIES, currencyLabel } from "@/lib/currency";
import { newPasswordError, nameError, currentPasswordError } from "@/lib/auth-rules";
import { showApiError } from "@/lib/api-error";
import type { SessionUser } from "@/lib/session";
import { PageHeader } from "@/components/page-header";
import { Field, SelectField } from "@/components/form-fields";

/** What PATCH /users/me answers (roadmap 5.1): a token only after a password change. */
interface UpdateMeResponse {
  user: SessionUser;
  token?: string;
}

const SECTION = "rounded-[14px] border border-rule bg-paper p-5 sm:p-[26px]";
// The app's primary button (the list pages' "New …"), dimmed while it has
// nothing to save.
const SAVE =
  "inline-flex h-11 items-center rounded-[9px] bg-ink px-4 text-[15px] font-semibold text-paper hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * The account's own settings (roadmap 5.1 and 5.4): the currency new work
 * starts in, the name on the top bar, and the password. Three small forms,
 * each saved on its own, so changing the currency never asks for a password.
 */
export default function SettingsPage() {
  const { user, currency, updateUser } = useAuth();

  return (
    <div className="space-y-7">
      <PageHeader title="Settings" subtitle={user?.email} />
      <div className="grid max-w-[720px] gap-6">
        {/* Keyed on the stored values, so a refresh from /auth/me resets the
            form to what the account really holds. */}
        <CurrencyForm key={`c-${currency}`} currency={currency} onSaved={updateUser} />
        <NameForm key={`n-${user?.fullName ?? ""}`} fullName={user?.fullName ?? ""} onSaved={updateUser} />
        <PasswordForm onSaved={updateUser} />
      </div>
    </div>
  );
}

type OnSaved = (user: SessionUser, token?: string) => void;

function CurrencyForm({ currency, onSaved }: { currency: string; onSaved: OnSaved }) {
  const [value, setValue] = useState(currency);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.patch<UpdateMeResponse>("/users/me", { currency: value });
      onSaved(res.data.user);
      toast.success(`New projects and invoices will be in ${value}`);
    } catch (err) {
      showApiError(err, "Failed to save the currency");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className={SECTION} aria-labelledby="currency-heading">
      <h2 id="currency-heading" className="font-display text-xl font-semibold">
        Currency
      </h2>
      <p className="mt-1 text-sm text-ink-soft">
        New projects and invoices start in this currency. Existing invoices and
        projects keep the one they were made in.
      </p>
      <div className="mt-4 max-w-sm">
        <SelectField label="Default currency" value={value} onChange={setValue} required>
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {currencyLabel(c)}
            </option>
          ))}
        </SelectField>
      </div>
      <button type="submit" className={`${SAVE} mt-5`} disabled={saving || value === currency}>
        {saving ? "Saving…" : "Save currency"}
      </button>
    </form>
  );
}

function NameForm({ fullName, onSaved }: { fullName: string; onSaved: OnSaved }) {
  const [value, setValue] = useState(fullName);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const problem = nameError(value);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const res = await api.patch<UpdateMeResponse>("/users/me", { fullName: value.trim() });
      onSaved(res.data.user);
      toast.success("Name saved");
    } catch (err) {
      showApiError(err, "Failed to save your name");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className={SECTION} aria-labelledby="name-heading">
      <h2 id="name-heading" className="font-display text-xl font-semibold">
        Name
      </h2>
      <div className="mt-4 max-w-sm">
        <Field
          label="Full name"
          value={value}
          onChange={(v) => {
            setValue(v);
            setError(undefined);
          }}
          required
          autoComplete="name"
          error={error}
        />
      </div>
      <button
        type="submit"
        className={`${SAVE} mt-5`}
        disabled={saving || value.trim() === fullName}
      >
        {saving ? "Saving…" : "Save name"}
      </button>
    </form>
  );
}

const NO_PASSWORDS = { current: "", next: "", confirm: "" };

function PasswordForm({ onSaved }: { onSaved: OnSaved }) {
  const [form, setForm] = useState(NO_PASSWORDS);
  const [errors, setErrors] = useState<Partial<Record<keyof typeof NO_PASSWORDS, string>>>({});
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof NO_PASSWORDS) => (v: string) => {
    setForm((p) => ({ ...p, [key]: v }));
    setErrors((p) => ({ ...p, [key]: undefined }));
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const problems = {
      current: currentPasswordError(form.current) && "Enter your current password.",
      next: newPasswordError(form.next),
      confirm: form.confirm !== form.next ? "The two new passwords don't match." : undefined,
    };
    setErrors(problems);
    if (Object.values(problems).some(Boolean)) return;

    setSaving(true);
    try {
      const res = await api.patch<UpdateMeResponse>("/users/me", {
        currentPassword: form.current,
        newPassword: form.next,
      });
      // Every older token stops working now, this one included: keep this
      // session on the new one (roadmap 5.1).
      onSaved(res.data.user, res.data.token);
      setForm(NO_PASSWORDS);
      toast.success("Password changed. Other devices have been signed out.");
    } catch (err) {
      showApiError(err, "Failed to change the password");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className={SECTION} aria-labelledby="password-heading">
      <h2 id="password-heading" className="font-display text-xl font-semibold">
        Password
      </h2>
      <p className="mt-1 text-sm text-ink-soft">
        Changing it signs you out everywhere else.
      </p>
      <div className="mt-4 grid max-w-sm gap-4">
        <Field
          label="Current password"
          type="password"
          value={form.current}
          onChange={set("current")}
          required
          autoComplete="current-password"
          error={errors.current}
        />
        <Field
          label="New password"
          type="password"
          value={form.next}
          onChange={set("next")}
          required
          autoComplete="new-password"
          error={errors.next}
        />
        <Field
          label="Repeat the new password"
          type="password"
          value={form.confirm}
          onChange={set("confirm")}
          required
          autoComplete="new-password"
          error={errors.confirm}
        />
      </div>
      <button type="submit" className={`${SAVE} mt-5`} disabled={saving}>
        {saving ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}
