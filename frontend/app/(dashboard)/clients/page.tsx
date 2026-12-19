"use client";

import { useEffect, useState } from "react";
import api from "@/lib/axios";
import toast from "react-hot-toast";
import { stripEmpty } from "@/lib/payload";
import { showApiError } from "@/lib/api-error";
import { ConfirmDialog } from "@/components/confirm-dialog";

interface Client {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  address: string | null;
  notes: string | null;
}

const EMPTY: Omit<Client, "id"> = {
  fullName: "",
  email: "",
  phone: "",
  company: "",
  address: "",
  notes: "",
};

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4 sm:items-center">
      <div className="my-auto max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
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

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-[13px] font-medium text-gray-600">
        {label} {required && <span className="text-red-400">*</span>}
      </label>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:bg-white focus:border-[#c8a97e] focus:ring-2 focus:ring-[#c8a97e]/20 transition"
      />
    </div>
  );
}

export default function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Client | null>(null);

  function f(key: keyof typeof EMPTY) {
    return (v: string) => setForm((p) => ({ ...p, [key]: v }));
  }

  async function load(p = page) {
    try {
      const res = await api.get<{ data: Client[]; total: number; page: number; totalPages: number }>("/clients", { params: { page: p, limit: 20 } });
      setClients(res.data.data);
      setTotal(res.data.total);
      setPage(res.data.page);
      setTotalPages(res.data.totalPages);
    } catch (err) {
      showApiError(err, "Failed to load clients");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function openAdd() {
    setEditing(null);
    setForm(EMPTY);
    setShowForm(true);
  }

  function openEdit(client: Client) {
    setEditing(client);
    setForm({
      fullName: client.fullName,
      email: client.email ?? "",
      phone: client.phone ?? "",
      company: client.company ?? "",
      address: client.address ?? "",
      notes: client.notes ?? "",
    });
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/clients/${editing.id}`, stripEmpty(form));
        toast.success("Client updated");
      } else {
        await api.post("/clients", stripEmpty(form));
        toast.success("Client added");
      }
      setShowForm(false);
      load(page);
    } catch (err) {
      showApiError(err, "Failed to save client");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(client: Client) {
    setDeletingId(client.id);
    try {
      await api.delete(`/clients/${client.id}`);
      setConfirmDelete(null);
      toast.success("Client deleted");
      load(page);
    } catch (err) {
      showApiError(err, "Failed to delete client");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Clients</h1>
          <p className="text-sm text-gray-400 mt-0.5">{total} total</p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-[#c8a97e] hover:bg-[#b8935f] text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Add Client
        </button>
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-100 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="w-6 h-6 rounded-full border-2 border-[#c8a97e] border-t-transparent animate-spin" />
          </div>
        ) : clients.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-center">
            <p className="text-sm text-gray-400">No clients yet</p>
            <button onClick={openAdd} className="mt-2 text-sm text-[#c8a97e] hover:underline">
              Add your first client
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/60">
                <th className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Name</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Company</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Email</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Phone</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {clients.map((client) => (
                <tr key={client.id} className="hover:bg-gray-50/60 transition-colors">
                  <td className="px-5 py-3.5 font-medium text-gray-900">{client.fullName}</td>
                  <td className="px-5 py-3.5 text-gray-500">{client.company ?? "—"}</td>
                  <td className="px-5 py-3.5 text-gray-500">{client.email ?? "—"}</td>
                  <td className="px-5 py-3.5 text-gray-500">{client.phone ?? "—"}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => openEdit(client)}
                        className="text-xs text-gray-400 hover:text-gray-700 px-2.5 py-1 rounded-md hover:bg-gray-100 transition-colors"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => setConfirmDelete(client)}
                        disabled={deletingId === client.id}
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
              onClick={() => load(page - 1)}
              disabled={page <= 1}
              className="px-3 py-1.5 text-xs font-medium text-gray-500 hover:text-gray-700 bg-white border border-gray-200 rounded-lg transition-colors disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => load(page + 1)}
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
        <Modal
          title={editing ? "Edit Client" : "Add Client"}
          onClose={() => setShowForm(false)}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="Full name" value={form.fullName} onChange={f("fullName")} required placeholder="John Doe" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Email" value={form.email ?? ""} onChange={f("email")} type="email" placeholder="john@example.com" />
              <Field label="Phone" value={form.phone ?? ""} onChange={f("phone")} placeholder="+1 555 000" />
            </div>
            <Field label="Company" value={form.company ?? ""} onChange={f("company")} placeholder="Acme Inc." />
            <Field label="Address" value={form.address ?? ""} onChange={f("address")} placeholder="123 Main St" />
            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-gray-600">Notes</label>
              <textarea
                value={form.notes ?? ""}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                rows={3}
                placeholder="Any additional notes…"
                className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:bg-white focus:border-[#c8a97e] focus:ring-2 focus:ring-[#c8a97e]/20 transition resize-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium bg-[#c8a97e] hover:bg-[#b8935f] text-white rounded-lg transition-colors disabled:opacity-60"
              >
                {saving ? "Saving…" : editing ? "Save changes" : "Add client"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Confirm before deleting */}
      {confirmDelete && (
        <ConfirmDialog
          title="Delete client"
          message={`Delete ${confirmDelete.fullName}? Their projects, tasks, expenses and invoices will be deleted too. This can't be undone.`}
          busy={deletingId === confirmDelete.id}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => handleDelete(confirmDelete)}
        />
      )}
    </div>
  );
}
