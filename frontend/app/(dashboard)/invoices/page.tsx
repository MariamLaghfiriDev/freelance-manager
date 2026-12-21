"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { formatDate, formatMoney } from "@/lib/format";
import { statusLabel, statusPill } from "@/lib/status";
import { showApiError } from "@/lib/api-error";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PRIMARY_BUTTON } from "@/components/page-header";

interface Client { id: string; fullName: string; }
interface Invoice {
  id: string;
  invoiceNumber: string;
  status: string;
  dueDate: string;
  totalAmount: number;
  client: Client | null;
}

const STATUSES = ["all", "draft", "sent", "paid", "overdue"];
/** The tabs add "all" on top of the real statuses. */
const filterLabel = (s: string) => (s === "all" ? "All" : statusLabel(s));

/**
 * The invoices list. Step 4.8 gives it the ledger treatment the other lists
 * already have; 4.7 only took the form off it — New invoice and Edit are
 * links to `/invoices/new` and `/invoices/[id]/edit` now, so the list is a
 * list again.
 */
export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Invoice | null>(null);

  // Both arguments are always passed: reading `page` and `filter` through a
  // default would make this a new function on every render, which is exactly
  // what the mount-only effect below must not depend on.
  const load = useCallback(async (p: number, status: string) => {
    try {
      const params: Record<string, string | number> = { page: p, limit: 20 };
      if (status !== "all") params.status = status;
      const res = await api.get<{ data: Invoice[]; total: number; page: number; totalPages: number }>(
        "/invoices",
        { params },
      );
      setInvoices(res.data.data);
      setTotal(res.data.total);
      setPage(res.data.page);
      setTotalPages(res.data.totalPages);
    } catch (err) { showApiError(err, "Failed to load invoices"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(1, "all"); }, [load]);

  function changeFilter(status: string) {
    setFilter(status);
    setPage(1);
    load(1, status);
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
        <Link href="/invoices/new" className={PRIMARY_BUTTON}>
          New invoice
        </Link>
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
        ) : invoices.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48">
            <p className="text-sm text-ink-soft">No invoices found</p>
            {filter === "all" && (
              <Link href="/invoices/new" className="mt-2 text-sm font-semibold text-ink hover:underline">
                Create your first invoice
              </Link>
            )}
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
              {invoices.map((inv) => (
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
                      <Link href={`/invoices/${inv.id}/edit`} className="text-xs text-ink-soft hover:text-ink px-2.5 py-1 rounded-md hover:bg-ledger transition-colors">Edit</Link>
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
