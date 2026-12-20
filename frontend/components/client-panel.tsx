"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { stripEmpty, toPatch } from "@/lib/payload";
import { showApiError } from "@/lib/api-error";
import { Field, TextareaField } from "@/components/form-fields";
import { SidePanel } from "@/components/side-panel";

/**
 * Add and edit a client (roadmap 4.4).
 *
 * The chrome — the panel, Escape, the footer buttons — belongs to
 * `SidePanel`, which every form in the app shares since 4.4b. What is left
 * here is the client's own fields and what saving one means. Both the list
 * and the client page mount this, which is why the save lives here rather
 * than in either page.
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
    <SidePanel
      title={client ? "Edit client" : "Add client"}
      submitLabel={client ? "Save changes" : "Add client"}
      busy={saving}
      onClose={onClose}
      onSubmit={handleSubmit}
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
    </SidePanel>
  );
}
