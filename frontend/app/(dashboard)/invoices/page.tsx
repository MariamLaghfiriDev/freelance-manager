"use client";

import { Suspense, useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import api from "@/lib/axios";
import toast from "react-hot-toast";
import { CURRENCY, formatDate, formatMoney } from "@/lib/format";
import { statusLabel, statusPill } from "@/lib/status";
import { stripEmpty, toPatch } from "@/lib/payload";
import { showApiError } from "@/lib/api-error";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, SelectField, TextareaField } from "@/components/form-fields";

interface Client { id: string; fullName: string; }
interface Project { id: string; title: string; }
/**
 * `unitPrice` is the text in the box, not a number: a money field starts
 * empty rather than pre-filled with 0 (roadmap 4.4b), and "" is not a
 * number. It is parsed on submit, where it is validated anyway.
 */
interface InvoiceItem { description: string; quantity: number; unitPrice: string; }
interface Invoice {
  id: string;
  invoiceNumber: string;
  status: string;
  dueDate: string;
  totalAmount: number;
  notes: string | null;
  clientId: string;
  projectId: string | null;
  client: Client | null;
  items: InvoiceItem[];
}

const STATUSES = ["all", "draft", "sent", "paid", "overdue"];
/** The tabs add "all" on top of the real statuses. */
const filterLabel = (s: string) => (s === "all" ? "All" : statusLabel(s));

const EMPTY_ITEM: InvoiceItem = { description: "", quantity: 1, unitPrice: "" };

/** Emptying one of these in the edit form clears it on the server. */
const CLEARABLE = ["notes", "projectId"] as const;

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 p-4 sm:items-center">
      <div className="my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-paper shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-rule sticky top-0 bg-paper rounded-t-2xl z-10">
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
 * `/invoices?client=<id>&project=<id>` opens the form with both already
 * chosen, which is what "Create invoice from this project" links to
 * (roadmap 4.6). Reading the query string needs a Suspense boundary around
 * the hook, so the page proper is one component down. Step 4.7 replaces
 * this form with a page of its own.
 */
export default function InvoicesPage() {
  return (
    <Suspense fallback={null}>
      <InvoicesList />
    </Suspense>
  );
}

function InvoicesList() {
  const params = useSearchParams();
  const fromClient = params.get("client");
  const fromProject = params.get("project");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Invoice | null>(null);

  const [form, setForm] = useState({
    clientId: "", projectId: "", dueDate: "", status: "draft", notes: "",
  });
  const [items, setItems] = useState<InvoiceItem[]>([{ ...EMPTY_ITEM }]);
  // The line items are a grid, not separate fields, so their validation
  // message belongs to the whole block; every row input points at it.
  const [itemsError, setItemsError] = useState("");
  const itemsId = useId();
  const itemsErrorId = `${itemsId}-error`;

  async function load(p = page, status = filter) {
    try {
      const params: Record<string, string | number> = { page: p, limit: 20 };
      if (status !== "all") params.status = status;
      const [invRes, clientRes, projRes] = await Promise.all([
        api.get<{ data: Invoice[]; total: number; page: number; totalPages: number }>("/invoices", { params }),
        api.get<{ data: Client[] }>("/clients", { params: { limit: 100 } }),
        api.get<{ data: Project[] }>("/projects", { params: { limit: 100 } }),
      ]);
      setInvoices(invRes.data.data);
      setTotal(invRes.data.total);
      setPage(invRes.data.page);
      setTotalPages(invRes.data.totalPages);
      setClients(clientRes.data.data);
      setProjects(projRes.data.data);
    } catch (err) { showApiError(err, "Failed to load invoices"); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  // Arriving from a project: open the form with that client and project
  // already chosen. Runs once — both ids come from the URL the page was
  // opened with.
  const preselected = useRef(false);
  useEffect(() => {
    if (!fromClient || preselected.current) return;
    preselected.current = true;
    setEditing(null);
    setForm({
      clientId: fromClient,
      projectId: fromProject ?? "",
      dueDate: "",
      status: "draft",
      notes: "",
    });
    setItems([{ ...EMPTY_ITEM }]);
    setItemsError("");
    setShowForm(true);
  }, [fromClient, fromProject]);

  function changeFilter(status: string) {
    setFilter(status);
    setPage(1);
    load(1, status);
  }

  const visible = invoices;

  function openAdd() {
    setEditing(null);
    setForm({ clientId: "", projectId: "", dueDate: "", status: "draft", notes: "" });
    setItems([{ ...EMPTY_ITEM }]);
    setItemsError("");
    setShowForm(true);
  }

  function openEdit(inv: Invoice) {
    setEditing(inv);
    setForm({
      clientId: inv.clientId,
      projectId: inv.projectId ?? "",
      dueDate: inv.dueDate.slice(0, 10),
      status: inv.status,
      notes: inv.notes ?? "",
    });
    setItems(inv.items.length > 0 ? inv.items.map((i) => ({ description: i.description, quantity: i.quantity, unitPrice: String(i.unitPrice) })) : [{ ...EMPTY_ITEM }]);
    setItemsError("");
    setShowForm(true);
  }

  function updateItem(idx: number, key: keyof InvoiceItem, val: string) {
    setItemsError("");
    setItems((prev) => prev.map((item, i) => {
      if (i !== idx) return item;
      if (key === "description") return { ...item, description: val };
      // The unit price is kept as typed, so the box can be empty while you
      // are still filling it in; submit is where it has to be a number.
      if (key === "unitPrice") return { ...item, unitPrice: val };
      // Quantity must be a whole number, or the API rejects the line (400).
      const n = Number(val);
      if (!Number.isFinite(n)) return { ...item, quantity: 0 };
      return { ...item, quantity: Math.trunc(n) };
    }));
  }

  function addItem() { setItems((prev) => [...prev, { ...EMPTY_ITEM }]); }
  function removeItem(idx: number) { setItems((prev) => prev.filter((_, i) => i !== idx)); }

  /** The unit price as the API will read it: at most 2 decimals, 0 if blank. */
  const priceOf = (item: InvoiceItem) => {
    const n = Number(item.unitPrice);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  };

  const itemsTotal = items.reduce((s, i) => s + i.quantity * priceOf(i), 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const itemsProblem =
      items.length === 0
        ? "An invoice needs at least one line"
        : items.some((i) => !i.description.trim())
          ? "All items need a description"
          : items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1)
            ? "Quantity must be a whole number, 1 or more"
            : items.some((i) => !(priceOf(i) > 0))
              ? "Unit price must be greater than 0"
              : "";
    if (itemsProblem) {
      // Both: the toast is what you notice, the inline message is what a
      // screen reader reads out of the field it belongs to.
      setItemsError(itemsProblem);
      return toast.error(itemsProblem);
    }
    setItemsError("");
    setSaving(true);
    const body = {
      clientId: form.clientId,
      projectId: form.projectId,
      dueDate: form.dueDate,
      status: form.status,
      notes: form.notes,
    };
    // The unit price is held as typed; the API wants a number.
    const lines = items.map((i) => ({
      description: i.description,
      quantity: i.quantity,
      unitPrice: priceOf(i),
    }));
    try {
      if (editing) {
        // Choosing "None" for the project unlinks it, instead of silently
        // leaving the old one in place.
        await api.patch(`/invoices/${editing.id}`, { ...toPatch(body, CLEARABLE), items: lines });
        toast.success("Invoice updated");
      } else {
        await api.post("/invoices", { ...stripEmpty(body), items: lines });
        toast.success("Invoice created");
      }
      setShowForm(false);
      load(page, filter);
    } catch (err) { showApiError(err, "Failed to save invoice"); }
    finally { setSaving(false); }
  }

  async function handleDelete(invoice: Invoice) {
    setDeletingId(invoice.id);
    try {
      await api.delete(`/invoices/${invoice.id}`);
      setConfirmDelete(null);
      toast.success("Invoice deleted");
      load(page, filter);
    } catch (err) { showApiError(err, "Failed to delete invoice"); }
    finally { setDeletingId(null); }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Invoices</h1>
          <p className="text-sm text-ink-soft mt-0.5">{total} {filter === "all" ? "total" : filterLabel(filter).toLowerCase()}</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-ink hover:bg-ink/90 text-paper text-sm font-medium px-4 py-2 rounded-lg transition-colors">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Invoice
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex max-w-full gap-1 overflow-x-auto bg-ledger p-1 rounded-lg w-fit">
        {STATUSES.map((s) => (
          <button key={s} onClick={() => changeFilter(s)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${filter === s ? "bg-paper text-ink shadow-sm" : "text-ink-soft hover:text-ink"}`}>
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
            <p className="text-sm text-ink-soft">No invoices found</p>
            {filter === "all" && <button onClick={openAdd} className="mt-2 text-sm text-ink hover:underline">Create your first invoice</button>}
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-rule bg-ledger/60">
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Invoice</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Client</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Due</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Amount</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Status</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {visible.map((inv) => (
                <tr key={inv.id} className="hover:bg-ledger/60 transition-colors">
                  <td className="px-5 py-3.5">
                    <Link href={`/invoices/${inv.id}`} className="font-medium text-ink hover:text-ink transition-colors">
                      {inv.invoiceNumber}
                    </Link>
                  </td>
                  <td className="px-5 py-3.5 text-ink-soft">{inv.client?.fullName ?? "—"}</td>
                  <td className="px-5 py-3.5 text-ink-soft text-xs">{formatDate(inv.dueDate)}</td>
                  <td className="px-5 py-3.5 font-medium text-ink">{formatMoney(inv.totalAmount)}</td>
                  <td className="px-5 py-3.5">
                    <span className={statusPill(inv.status)}>
                      {statusLabel(inv.status)}
                    </span>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-2">
                      <Link href={`/invoices/${inv.id}`} className="text-xs text-ink-soft hover:text-ink px-2.5 py-1 rounded-md hover:bg-ledger transition-colors">View</Link>
                      <button onClick={() => openEdit(inv)} className="text-xs text-ink-soft hover:text-ink px-2.5 py-1 rounded-md hover:bg-ledger transition-colors">Edit</button>
                      <button onClick={() => setConfirmDelete(inv)} disabled={deletingId === inv.id}
                        className="text-xs text-ink-soft hover:text-due px-2.5 py-1 rounded-md hover:bg-due-soft transition-colors disabled:opacity-50">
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
        <Modal title={editing ? `Edit ${editing.invoiceNumber}` : "New Invoice"} onClose={() => setShowForm(false)}>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Client" value={form.clientId} onChange={(v) => setForm((p) => ({ ...p, clientId: v }))} required>
                <option value="">Select client…</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
              </SelectField>
              <SelectField label="Project" value={form.projectId} onChange={(v) => setForm((p) => ({ ...p, projectId: v }))}>
                <option value="">None</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </SelectField>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Due date" type="date" required value={form.dueDate} onChange={(v) => setForm((p) => ({ ...p, dueDate: v }))} />
              <SelectField label="Status" value={form.status} onChange={(v) => setForm((p) => ({ ...p, status: v }))}>
                {STATUSES.filter((s) => s !== "all").map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </SelectField>
            </div>

            {/* Items. Each cell gets its own hidden label: the column headers
                below are decoration, and a row has no other name to go by. */}
            <div className="space-y-2">
              <span className="block text-[13px] font-medium text-ink-soft">Line items</span>
              <div className="overflow-x-auto rounded-lg border border-rule">
                <div className="grid min-w-[26rem] grid-cols-12 gap-0 bg-ledger px-3 py-2 border-b border-rule text-xs font-medium text-ink-soft uppercase tracking-wide">
                  <span className="col-span-6">Description<span className="text-due"> *</span></span>
                  <span className="col-span-2 text-center">Qty<span className="text-due"> *</span></span>
                  <span className="col-span-3 text-right">Unit price ({CURRENCY})<span className="text-due"> *</span></span>
                  <span className="col-span-1" />
                </div>
                {items.map((item, idx) => (
                  <div key={idx} className="grid min-w-[26rem] grid-cols-12 gap-0 items-center border-b border-rule last:border-0">
                    <div className="col-span-6 border-r border-rule">
                      <label htmlFor={`${itemsId}-${idx}-description`} className="sr-only">
                        Description, line {idx + 1} *
                      </label>
                      <input id={`${itemsId}-${idx}-description`} value={item.description} onChange={(e) => updateItem(idx, "description", e.target.value)}
                        placeholder="Service description" required
                        aria-invalid={itemsError ? true : undefined}
                        aria-describedby={itemsError ? itemsErrorId : undefined}
                        className="w-full px-3 py-2.5 text-sm text-ink placeholder:text-ink-soft outline-none focus:bg-ledger transition" />
                    </div>
                    <div className="col-span-2 border-r border-rule">
                      <label htmlFor={`${itemsId}-${idx}-quantity`} className="sr-only">
                        Quantity, line {idx + 1} *
                      </label>
                      <input id={`${itemsId}-${idx}-quantity`} type="number" min={1} step="1" required value={item.quantity} onChange={(e) => updateItem(idx, "quantity", e.target.value)}
                        aria-invalid={itemsError ? true : undefined}
                        aria-describedby={itemsError ? itemsErrorId : undefined}
                        className="w-full px-3 py-2.5 text-sm text-ink text-center outline-none focus:bg-ledger transition" />
                    </div>
                    <div className="col-span-3 border-r border-rule">
                      <label htmlFor={`${itemsId}-${idx}-unitPrice`} className="sr-only">
                        Unit price ({CURRENCY}), line {idx + 1} *
                      </label>
                      <input id={`${itemsId}-${idx}-unitPrice`} type="number" min="0.01" step="0.01" required placeholder="0.00" value={item.unitPrice} onChange={(e) => updateItem(idx, "unitPrice", e.target.value)}
                        aria-invalid={itemsError ? true : undefined}
                        aria-describedby={itemsError ? itemsErrorId : undefined}
                        className="w-full px-3 py-2.5 text-sm text-ink text-right outline-none focus:bg-ledger transition" />
                    </div>
                    <div className="col-span-1 flex justify-center">
                      <button type="button" onClick={() => removeItem(idx)} disabled={items.length === 1}
                        aria-label={`Remove line ${idx + 1}`}
                        className="p-1 text-ink-soft hover:text-due transition-colors disabled:opacity-30">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {itemsError && (
                <p id={itemsErrorId} className="text-xs text-due">{itemsError}</p>
              )}
              <div className="flex items-center justify-between">
                <button type="button" onClick={addItem} className="text-xs text-ink hover:text-ink font-medium transition-colors">
                  + Add line item
                </button>
                <span className="text-sm font-semibold text-ink">
                  Total: {formatMoney(itemsTotal)}
                </span>
              </div>
            </div>

            <TextareaField
              label="Notes"
              value={form.notes}
              onChange={(v) => setForm((p) => ({ ...p, notes: v }))}
              rows={2}
              placeholder="Payment terms, bank details…"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-ink-soft hover:bg-ledger rounded-lg transition-colors">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium bg-ink hover:bg-ink/90 text-paper rounded-lg transition-colors disabled:opacity-60">
                {saving ? "Saving…" : editing ? "Save changes" : "Create invoice"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Confirm before deleting */}
      {confirmDelete && (
        <ConfirmDialog
          title="Delete invoice"
          message={`Delete ${confirmDelete.invoiceNumber}? This can't be undone.`}
          busy={deletingId === confirmDelete.id}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => handleDelete(confirmDelete)}
        />
      )}
    </div>
  );
}
