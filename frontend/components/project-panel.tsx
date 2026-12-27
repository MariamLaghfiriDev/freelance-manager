"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { CURRENCIES, currencyLabel } from "@/lib/currency";
import { useAuth } from "@/lib/auth-context";
import { statusLabel } from "@/lib/status";
import { stripEmpty, toPatch } from "@/lib/payload";
import { showApiError } from "@/lib/api-error";
import { Field, SelectField, TextareaField } from "@/components/form-fields";
import { SidePanel } from "@/components/side-panel";

/**
 * Add and edit a project (roadmap 4.5).
 *
 * Both the list and the project's own page open this — the list rows became
 * plain links, so Edit moved onto the page, and a form in two places has to
 * be one component or the two copies drift.
 *
 * It fetches the clients for its own select rather than taking them as a
 * prop, so a page that never opens the panel never pays for that request.
 */

export interface ProjectFields {
  id: string;
  title: string;
  description: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  budget: number | null;
  currency: string;
  clientId: string;
}

interface Client {
  id: string;
  fullName: string;
}

const STATUSES = ["pending", "in_progress", "completed", "cancelled"];

/** Emptying one of these in the edit form clears it on the server (3.12). */
const CLEARABLE = ["description", "budget", "startDate", "endDate"] as const;

const EMPTY = {
  title: "",
  description: "",
  status: "pending",
  startDate: "",
  endDate: "",
  budget: "",
  currency: "",
  clientId: "",
};

/** A date column arrives as an ISO string; the input wants YYYY-MM-DD. */
const dateValue = (v: string | null) => (v ? String(v).slice(0, 10) : "");

export function ProjectPanel({
  project,
  defaultClientId,
  onClose,
  onSaved,
}: {
  /** The project being edited, or null to create one. */
  project: ProjectFields | null;
  /** Preselect a client when creating (from a client's "New project"). */
  defaultClientId?: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { currency: accountCurrency } = useAuth();
  const [clients, setClients] = useState<Client[]>([]);
  const [form, setForm] = useState(() =>
    project
      ? {
          title: project.title,
          description: project.description ?? "",
          status: project.status,
          startDate: dateValue(project.startDate),
          endDate: dateValue(project.endDate),
          budget: project.budget ? String(project.budget) : "",
          currency: project.currency,
          clientId: project.clientId,
        }
      : // A new project starts in the account's currency (roadmap 5.4).
        { ...EMPTY, currency: accountCurrency, clientId: defaultClientId ?? "" },
  );
  const [saving, setSaving] = useState(false);

  const f = (key: keyof typeof EMPTY) => (v: string) =>
    setForm((p) => ({ ...p, [key]: v }));

  useEffect(() => {
    api
      .get<{ data: Client[] }>("/clients", { params: { limit: 100 } })
      .then((res) => setClients(res.data.data))
      .catch((err) => showApiError(err, "Failed to load clients"));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const body = {
      title: form.title,
      description: form.description,
      status: form.status,
      startDate: form.startDate,
      endDate: form.endDate,
      clientId: form.clientId,
      currency: form.currency,
      // "" keeps it out of a POST and clears it on a PATCH; a number is sent.
      budget: form.budget ? Number(form.budget) : "",
    };
    try {
      if (project) {
        await api.patch(`/projects/${project.id}`, toPatch(body, CLEARABLE));
        toast.success("Project updated");
      } else {
        await api.post("/projects", stripEmpty(body));
        toast.success("Project created");
      }
      onSaved();
    } catch (err) {
      showApiError(err, "Failed to save project");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SidePanel
      title={project ? "Edit project" : "New project"}
      submitLabel={project ? "Save changes" : "Create project"}
      busy={saving}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <Field label="Title" value={form.title} onChange={f("title")} required placeholder="Website redesign" />

      <SelectField label="Client" value={form.clientId} onChange={f("clientId")} required>
        <option value="">Select a client…</option>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>{c.fullName}</option>
        ))}
      </SelectField>

      <SelectField label="Status" value={form.status} onChange={f("status")}>
        {STATUSES.map((s) => (
          <option key={s} value={s}>{statusLabel(s)}</option>
        ))}
      </SelectField>

      <TextareaField
        label="Description"
        value={form.description}
        onChange={f("description")}
        rows={3}
        placeholder="Project details…"
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Start date" value={form.startDate} onChange={f("startDate")} type="date" />
        <Field label="End date" value={form.endDate} onChange={f("endDate")} type="date" />
      </div>

      {/* Empty, not 0: a budget of zero is a real answer and should not be
          the one already typed in for you (4.4b). */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Budget (${form.currency})`} value={form.budget} onChange={f("budget")} type="number" placeholder="0.00" />
        {/* The budget and the expenses are in this; invoices made from the
            project start in it. Existing invoices keep their own. */}
        <SelectField label="Currency" value={form.currency} onChange={f("currency")} required>
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>{currencyLabel(c)}</option>
          ))}
        </SelectField>
      </div>
    </SidePanel>
  );
}
