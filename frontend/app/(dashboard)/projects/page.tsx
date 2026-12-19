"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import toast from "react-hot-toast";
import { formatMoney } from "@/lib/format";
import { stripEmpty } from "@/lib/payload";
import { showApiError } from "@/lib/api-error";
import { ConfirmDialog } from "@/components/confirm-dialog";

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

const STATUS_LABELS: Record<string, string> = {
  all: "All",
  pending: "Pending",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-700",
  in_progress: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  cancelled: "bg-gray-100 text-gray-500",
};

const EMPTY = {
  title: "",
  description: "",
  status: "pending",
  startDate: "",
  endDate: "",
  budget: "",
  clientId: "",
};

function Field({ label, value, onChange, type = "text", required, placeholder }: {
  label: string; value: string; onChange: (v: string) => void;
  type?: string; required?: boolean; placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-[13px] font-medium text-gray-600">
        {label}{required && <span className="text-red-400"> *</span>}
      </label>
      <input
        type={type} required={required} value={value}
        onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:bg-white focus:border-[#c8a97e] focus:ring-2 focus:ring-[#c8a97e]/20 transition"
      />
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4 sm:items-center">
      <div className="my-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 sticky top-0 bg-white rounded-t-2xl">
          <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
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

export default function ProjectsPage() {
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
    const payload = {
      ...stripEmpty({
        title: form.title,
        description: form.description,
        status: form.status,
        startDate: form.startDate,
        endDate: form.endDate,
        clientId: form.clientId,
      }),
      ...(form.budget ? { budget: Number(form.budget) } : {}),
    };
    try {
      if (editing) {
        await api.patch(`/projects/${editing.id}`, payload);
        toast.success("Project updated");
      } else {
        await api.post("/projects", payload);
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
          <h1 className="text-xl font-semibold text-gray-900">Projects</h1>
          <p className="text-sm text-gray-400 mt-0.5">{total} {filter === "all" ? "total" : STATUS_LABELS[filter].toLowerCase()}</p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-[#c8a97e] hover:bg-[#b8935f] text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Project
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex max-w-full gap-1 overflow-x-auto bg-gray-100 p-1 rounded-lg w-fit">
        {STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => changeFilter(s)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              filter === s ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
            }`}
          >
            {STATUS_LABELS[s]}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-100 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="w-6 h-6 rounded-full border-2 border-[#c8a97e] border-t-transparent animate-spin" />
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48">
            <p className="text-sm text-gray-400">No projects found</p>
            {filter === "all" && (
              <button onClick={openAdd} className="mt-2 text-sm text-[#c8a97e] hover:underline">
                Create your first project
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/60">
                <th className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Project</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Client</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Status</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Budget</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {visible.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50/60 transition-colors">
                  <td className="px-5 py-3.5">
                    <Link href={`/projects/${p.id}`} className="font-medium text-gray-900 hover:text-[#c8a97e] transition-colors">
                      {p.title}
                    </Link>
                    {p.description && <p className="text-xs text-gray-400 mt-0.5 truncate max-w-48">{p.description}</p>}
                  </td>
                  <td className="px-5 py-3.5 text-gray-500">{p.client?.fullName ?? "—"}</td>
                  <td className="px-5 py-3.5">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[p.status]}`}>
                      {STATUS_LABELS[p.status]}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-gray-500">
                    {p.budget ? formatMoney(p.budget) : "—"}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-2">
                      <Link href={`/projects/${p.id}`} className="text-xs text-gray-400 hover:text-gray-700 px-2.5 py-1 rounded-md hover:bg-gray-100 transition-colors">View</Link>
                      <button onClick={() => openEdit(p)} className="text-xs text-gray-400 hover:text-gray-700 px-2.5 py-1 rounded-md hover:bg-gray-100 transition-colors">Edit</button>
                      <button
                        onClick={() => setConfirmDelete(p)}
                        disabled={deletingId === p.id}
                        className="text-xs text-gray-400 hover:text-red-500 px-2.5 py-1 rounded-md hover:bg-red-50 transition-colors disabled:opacity-50"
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
          <p className="text-xs text-gray-400">Page {page} of {totalPages}</p>
          <div className="flex gap-1">
            <button
              onClick={() => load(page - 1, filter)}
              disabled={page <= 1}
              className="px-3 py-1.5 text-xs font-medium text-gray-500 hover:text-gray-700 bg-white border border-gray-200 rounded-lg transition-colors disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => load(page + 1, filter)}
              disabled={page >= totalPages}
              className="px-3 py-1.5 text-xs font-medium text-gray-500 hover:text-gray-700 bg-white border border-gray-200 rounded-lg transition-colors disabled:opacity-40"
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

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-gray-600">Client <span className="text-red-400">*</span></label>
              <select
                required
                value={form.clientId}
                onChange={(e) => setForm((p) => ({ ...p, clientId: e.target.value }))}
                className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:bg-white focus:border-[#c8a97e] focus:ring-2 focus:ring-[#c8a97e]/20 transition"
              >
                <option value="">Select a client…</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-gray-600">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:bg-white focus:border-[#c8a97e] focus:ring-2 focus:ring-[#c8a97e]/20 transition"
              >
                {STATUSES.filter((s) => s !== "all").map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-gray-600">Description</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                rows={3}
                placeholder="Project details…"
                className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:bg-white focus:border-[#c8a97e] focus:ring-2 focus:ring-[#c8a97e]/20 transition resize-none"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Start date" value={form.startDate} onChange={f("startDate")} type="date" />
              <Field label="End date" value={form.endDate} onChange={f("endDate")} type="date" />
            </div>

            <Field label="Budget ($)" value={form.budget} onChange={f("budget")} type="number" placeholder="0" />

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium bg-[#c8a97e] hover:bg-[#b8935f] text-white rounded-lg transition-colors disabled:opacity-60">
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
