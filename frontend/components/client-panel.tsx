"use client";

import { useEffect, useId, useRef, useState } from "react";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { stripEmpty, toPatch } from "@/lib/payload";
import { showApiError } from "@/lib/api-error";
import { Field, TextareaField } from "@/components/form-fields";

/**
 * Add and edit a client, in a side panel (roadmap 4.4).
 *
 * The modal this replaces sat over the middle of the list; the design puts
 * the form down the right-hand side on desktop and over the whole screen on a
 * phone, so the list stays in view where there is room for it. It is still a
 * dialog: Escape, Cancel and the dimmed area all close it, and focus moves to
 * the first field on open.
 *
 * Both the list and the client page mount it, which is why the fields and the
 * save live here rather than in either page.
 */

export interface ClientFields {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  address: string | null;
  notes: string | null;
}

/** Emptying one of these in the edit form clears it on the server (3.12). */
const CLEARABLE = ["email", "phone", "company", "address", "notes"] as const;

const EMPTY = {
  fullName: "",
  email: "",
  phone: "",
  company: "",
  address: "",
  notes: "",
};

export function ClientPanel({
  client,
  onClose,
  onSaved,
}: {
  /** The client being edited, or null to add a new one. */
  client: ClientFields | null;
  onClose: () => void;
  /** Called with the saved client once the API has accepted it. */
  onSaved: (saved: ClientFields) => void;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState(() =>
    client
      ? {
          fullName: client.fullName,
          email: client.email ?? "",
          phone: client.phone ?? "",
          company: client.company ?? "",
          address: client.address ?? "",
          notes: client.notes ?? "",
        }
      : EMPTY,
  );
  const [saving, setSaving] = useState(false);

  const f = (key: keyof typeof EMPTY) => (v: string) =>
    setForm((p) => ({ ...p, [key]: v }));

  // Open with the first field focused, so typing starts where it should.
  useEffect(() => {
    panelRef.current?.querySelector("input")?.focus();
  }, []);

  // Escape closes — but not mid-save, so a request in flight can't be
  // abandoned half-done (same rule as the confirm dialog).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [saving, onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (client) {
        const res = await api.patch<ClientFields>(
          `/clients/${client.id}`,
          toPatch(form, CLEARABLE),
        );
        toast.success("Client updated");
        onSaved(res.data);
      } else {
        const res = await api.post<ClientFields>("/clients", stripEmpty(form));
        toast.success("Client added");
        onSaved(res.data);
      }
    } catch (err) {
      showApiError(err, "Failed to save client");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 print:hidden">
      {/* The list stays readable behind the panel on desktop; tapping the dim
          area closes, the same as Cancel. */}
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        onClick={() => !saving && onClose()}
        className="absolute inset-0 hidden cursor-default bg-ink/25 sm:block"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="absolute inset-0 flex flex-col overflow-y-auto border-rule bg-paper sm:left-auto sm:w-[420px] sm:border-l sm:shadow-[0_24px_48px_-32px_rgba(27,37,80,0.45)]"
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-[26px] sm:pt-[26px]">
          <h2 id={titleId} className="font-display text-[22px] font-bold">
            {client ? "Edit client" : "Add client"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink hover:bg-ledger disabled:opacity-60"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-1 flex-col gap-4 px-5 pt-[18px] pb-6 sm:px-[26px] sm:pb-[26px]"
        >
          <Field
            label="Full name"
            value={form.fullName}
            onChange={f("fullName")}
            required
            placeholder="Salma Bennani"
          />
          <Field
            label="Company"
            value={form.company}
            onChange={f("company")}
            placeholder="Atlas Café SARL"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Email"
              value={form.email}
              onChange={f("email")}
              type="email"
              placeholder="name@company.ma"
            />
            <Field
              label="Phone"
              value={form.phone}
              onChange={f("phone")}
              placeholder="+212 6…"
            />
          </div>
          <Field
            label="Address"
            value={form.address}
            onChange={f("address")}
            placeholder="12 Rue Tarik, Casablanca"
          />
          <TextareaField
            label="Notes"
            value={form.notes}
            onChange={f("notes")}
            rows={3}
            placeholder="How you met, preferred contact, payment terms…"
          />

          <div className="mt-auto flex gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="h-12 flex-1 rounded-[9px] bg-ink text-[15px] font-semibold text-paper hover:bg-ink/90 disabled:opacity-60"
            >
              {saving ? "Saving…" : client ? "Save changes" : "Add client"}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-12 rounded-[9px] border border-rule bg-paper px-[18px] text-[15px] font-semibold text-ink hover:bg-ledger disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
