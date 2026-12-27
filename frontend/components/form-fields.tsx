"use client";

import { useId } from "react";

/**
 * The form controls every page shares (roadmap 3.8).
 *
 * Each one owns its own `id` from useId(), so the same field can appear in
 * two places (a modal over a list, two line items) without the labels
 * pointing at the wrong input. The label is always a real <label htmlFor>,
 * a required field says so visibly as well as in the markup, and an `error`
 * is announced through aria-describedby instead of only being a toast.
 */

/**
 * The shape design/README.md gives every control: radius 9px, a 1px `rule`
 * border that becomes a 2px `ink` one on focus. The border width doesn't
 * change on focus (that would shift the text by a pixel) — an inset ring
 * draws the second pixel instead.
 */
const CONTROL =
  "w-full border border-rule bg-paper rounded-[9px] px-3.5 text-[15px] text-ink placeholder:text-ink-soft outline-none focus:border-ink focus:ring-1 focus:ring-inset focus:ring-ink transition";

/** Single-line controls are 46px tall; a textarea sizes itself by `rows`. */
export const CONTROL_LINE = `${CONTROL} h-[46px]`;

export function Label({
  htmlFor,
  children,
  required,
}: {
  htmlFor: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label htmlFor={htmlFor} className="block text-sm font-semibold text-ink">
      {children}
      {required && <span className="text-due"> *</span>}
    </label>
  );
}

export function ErrorText({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="text-xs text-due">
      {children}
    </p>
  );
}

export function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
  placeholder,
  min,
  step,
  error,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  min?: string | number;
  step?: string | number;
  error?: string;
  autoComplete?: string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} required={required}>{label}</Label>
      <input
        id={id}
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        min={min}
        step={step}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={CONTROL_LINE}
      />
      {error && <ErrorText id={errorId}>{error}</ErrorText>}
    </div>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  required,
  error,
  disabled,
  hint,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  error?: string;
  disabled?: boolean;
  /** A short line under the control, read out with it. */
  hint?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error && errorId, hint && hintId].filter(Boolean).join(" ");
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} required={required}>{label}</Label>
      <select
        id={id}
        required={required}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`${CONTROL_LINE} disabled:cursor-not-allowed disabled:bg-ledger disabled:text-ink-soft`}
      >
        {children}
      </select>
      {hint && (
        <p id={hintId} className="text-[13px] text-ink-soft">
          {hint}
        </p>
      )}
      {error && <ErrorText id={errorId}>{error}</ErrorText>}
    </div>
  );
}

export function TextareaField({
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
  required,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
  required?: boolean;
  error?: string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} required={required}>{label}</Label>
      <textarea
        id={id}
        rows={rows}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`${CONTROL} resize-none py-3`}
      />
      {error && <ErrorText id={errorId}>{error}</ErrorText>}
    </div>
  );
}
