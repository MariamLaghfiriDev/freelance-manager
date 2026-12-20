"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import api from "@/lib/axios";
import toast from "react-hot-toast";
import { CURRENCY, formatMoney } from "@/lib/format";
import { statusLabel, statusPill } from "@/lib/status";
import { stripEmpty, toPatch } from "@/lib/payload";
import { showApiError } from "@/lib/api-error";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, SelectField, TextareaField } from "@/components/form-fields";

interface Client { id: string; fullName: string; }
interface Project {
  id: string;
  title: string;
  description: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  budget: number | null;
  clientId: string;
  client: Client | null;
}

const STATUSES = ["all", "pending", "in_progress", "completed", "cancelled"];

/** The tabs add "all" on top of the real statuses. */
const filterLabel = (s: string) => (s === "all" ? "All" : statusLabel(s));

/** Emptying one of these in the edit form clears it on the server. */
const CLEARABLE = ["description", "budget", "startDate", "endDate"] as const;

const EMPTY = {
  title: "",
  description: "",
  status: "pending",
  startDate: "",
  endDate: "",
  budget: "",
  clientId: "",
};

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 p-4 sm:items-center">
      <div className="my-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-paper shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-rule sticky top-0 bg-paper rounded-t-2xl">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          <button onClick={onClose} className="text-ink-soft hover:text-ink-soft transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

/**
 * `/projects?client=<id>` opens the form with that client chosen, which is
 * what "New project" on a client's page links to (roadmap 4.4). Reading the
 * query string needs a Suspense boundary around the hook, so the page proper
 * is one component down.
 */
export default function ProjectsPage() {
  return (
    <Suspense fallback={null}>
      <ProjectsList />
    </Suspense>
  );
}

function ProjectsList() {
  const preselectedClient = useSearchParams().get("client");
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Project | null>(null);

  const f = (key: keyof typeof EMPTY) => (v: string) => setForm((p) => ({ ...p, [key]: v }));

  async function load(p = page, status = filter) {
    try {
      const params: Record<string, string | number> = { page: p, limit: 20 };
      if (status !== "all") params.status = status;
      const [projRes, clientRes] = await Promise.all([
        api.get<{ data: Project[]; total: number; page: number; totalPages: number }>("/projects", { params }),
        api.get<{ data: Client[] }>("/clients", { params: { limit: 100 } }),
      ]);
      setProjects(projRes.data.data);
      setTotal(projRes.data.total);
      setPage(projRes.data.page);
      setTotalPages(projRes.data.totalPages);
      setClients(clientRes.data.data);
    } catch (err) {
      showApiError(err, "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  // Arriving from a client's page: open the form on that client. Runs once —
  // the id comes from the URL the page was opened with.
  useEffect(() => {
    if (!preselectedClient) return;
    setEditing(null);
    setForm({ ...EMPTY, clientId: preselectedClient });
    setShowForm(true);
  }, [preselectedClient]);

  function changeFilter(status: string) {
    setFilter(status);
    setPage(1);
    load(1, status);
  }

  const visible = projects;

  function openAdd() {
    setEditing(null);
    setForm(EMPTY);
    setShowForm(true);
  }

  function openEdit(p: Project) {
    setEditing(p);
    setForm({
      title: p.title,
      description: p.description ?? "",
      status: p.status,
      startDate: p.startDate ? p.startDate.slice(0, 10) : "",
      endDate: p.endDate ? p.endDate.slice(0, 10) : "",
      budget: p.budget ? String(p.budget) : "",
      clientId: p.clientId,
    });
    setShowForm(true);
  }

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
      // "" keeps it out of a POST and clears it on a PATCH; a number is sent.
      budget: form.budget ? Number(form.budget) : "",
    };
    try {
      if (editing) {
        await api.patch(`/projects/${editing.id}`, toPatch(body, CLEARABLE));
        toast.success("Project updated");
      } else {
        await api.post("/projects", stripEmpty(body));
        toast.success("Project created");
      }
      setShowForm(false);
      load(page, filter);
    } catch (err) {
      showApiError(err, "Failed to save project");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(project: Project) {
    setDeletingId(project.id);
    try {
      await api.delete(`/projects/${project.id}`);
      setConfirmDelete(null);
      toast.success("Project deleted");
      load(page, filter);
    } catch (err) {
      showApiError(err, "Failed to delete project");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Projects</h1>
          <p className="text-sm text-ink-soft mt-0.5">{total} {filter === "all" ? "total" : filterLabel(filter).toLowerCase()}</p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-ink hover:bg-ink/90 text-paper text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Project
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex max-w-full gap-1 overflow-x-auto bg-ledger p-1 rounded-lg w-fit">
        {STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => changeFilter(s)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              filter === s ? "bg-paper text-ink shadow-sm" : "text-ink-soft hover:text-ink"
            }`}
          >
            {filterLabel(s)}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-paper border border-rule rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="w-6 h-6 rounded-full border-2 border-ink border-t-transparent animate-spin" />
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48">
            <p className="text-sm text-ink-soft">No projects found</p>
            {filter === "all" && (
              <button onClick={openAdd} className="mt-2 text-sm text-ink hover:underline">
                Create your first project
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-rule bg-ledger/60">
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Project</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Client</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Status</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Budget</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {visible.map((p) => (
                <tr key={p.id} className="hover:bg-ledger/60 transition-colors">
                  <td className="px-5 py-3.5">
                    <Link href={`/projects/${p.id}`} className="font-medium text-ink hover:text-ink transition-colors">
                      {p.title}
                    </Link>
                    {p.description && <p className="text-xs text-ink-soft mt-0.5 truncate max-w-48">{p.description}</p>}
                  </td>
                  <td className="px-5 py-3.5 text-ink-soft">{p.client?.fullName ?? "—"}</td>
                  <td className="px-5 py-3.5">
                    <span className={statusPill(p.status)}>
                      {statusLabel(p.status)}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-ink-soft">
                    {p.budget ? formatMoney(p.budget) : "—"}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-2">
                      <Link href={`/projects/${p.id}`} className="text-xs text-ink-soft hover:text-ink px-2.5 py-1 rounded-md hover:bg-ledger transition-colors">View</Link>
                      <button onClick={() => openEdit(p)} className="text-xs text-ink-soft hover:text-ink px-2.5 py-1 rounded-md hover:bg-ledger transition-colors">Edit</button>
                      <button
                        onClick={() => setConfirmDelete(p)}
                        disabled={deletingId === p.id}
                        className="text-xs text-ink-soft hover:text-due px-2.5 py-1 rounded-md hover:bg-due-soft transition-colors disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-ink-soft">Page {page} of {totalPages}</p>
          <div className="flex gap-1">
            <button
              onClick={() => load(page - 1, filter)}
              disabled={page <= 1}
              className="px-3 py-1.5 text-xs font-medium text-ink-soft hover:text-ink bg-paper border border-rule rounded-lg transition-colors disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => load(page + 1, filter)}
              disabled={page >= totalPages}
              className="px-3 py-1.5 text-xs font-medium text-ink-soft hover:text-ink bg-paper border border-rule rounded-lg transition-colors disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Modal */}
      {showForm && (
        <Modal title={editing ? "Edit Project" : "New Project"} onClose={() => setShowForm(false)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="Title" value={form.title} onChange={f("title")} required placeholder="Website redesign" />

            <SelectField label="Client" value={form.clientId} onChange={f("clientId")} required>
              <option value="">Select a client…</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
            </SelectField>

            <SelectField label="Status" value={form.status} onChange={f("status")}>
              {STATUSES.filter((s) => s !== "all").map((s) => (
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

            <Field label={`Budget (${CURRENCY})`} value={form.budget} onChange={f("budget")} type="number" placeholder="0" />

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-ink-soft hover:text-ink hover:bg-ledger rounded-lg transition-colors">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium bg-ink hover:bg-ink/90 text-paper rounded-lg transition-colors disabled:opacity-60">
                {saving ? "Saving…" : editing ? "Save changes" : "Create project"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Confirm before deleting. Invoices survive: invoice.project is
          SET NULL, so they are only unlinked, while tasks and expenses
          cascade away with the project. */}
      {confirmDelete && (
        <ConfirmDialog
          title="Delete project"
          message={`Delete ${confirmDelete.title}? Its tasks and expenses will be deleted too, and its invoices will no longer be linked to a project. This can't be undone.`}
          busy={deletingId === confirmDelete.id}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => handleDelete(confirmDelete)}
        />
      )}
    </div>
  );
}
