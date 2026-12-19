"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { formatMoney } from "@/lib/format";
import { isNotFound, showApiError } from "@/lib/api-error";
import { NotFoundPanel } from "@/components/not-found-panel";

interface Invoice {
  id: string;
  invoiceNumber: string;
  status: string;
  dueDate: string;
  totalAmount: number;
  notes: string | null;
  createdAt: string;
  client: { fullName: string; email: string | null; company: string | null; address: string | null } | null;
  project: { title: string } | null;
  items: { id: string; description: string; quantity: number; unitPrice: number; total: number }[];
}

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-gray-100 text-gray-500",
  sent: "bg-blue-100 text-blue-700",
  paid: "bg-green-100 text-green-700",
  overdue: "bg-red-100 text-red-600",
};
const STATUS_LABELS: Record<string, string> = { draft: "Draft", sent: "Sent", paid: "Paid", overdue: "Overdue" };

/**
 * The one move each status can make, so an invoice can be moved along without
 * opening the Edit form. A paid invoice has nowhere left to go.
 */
const NEXT_STATUS: Record<string, { status: string; label: string; style: string } | undefined> = {
  draft: { status: "sent", label: "Mark as sent", style: "bg-ink text-paper" },
  sent: { status: "paid", label: "Mark as paid", style: "bg-paid text-paper" },
  overdue: { status: "paid", label: "Mark as paid", style: "bg-paid text-paper" },
};



export default function InvoiceDetailPage({ params }: PageProps<"/invoices/[id]">) {
  const [id, setId] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);

  /** PATCH the status and keep the response, so the page never reloads. */
  async function saveStatus(status: string) {
    if (!id) return;
    setSavingStatus(true);
    try {
      const res = await api.patch<Invoice>(`/invoices/${id}`, { status });
      setInvoice(res.data);
      toast.success(`Invoice marked as ${STATUS_LABELS[status].toLowerCase()}`);
    } catch (err) {
      showApiError(err, "Failed to change the status");
    } finally {
      setSavingStatus(false);
    }
  }

  useEffect(() => { params.then(({ id }) => setId(id)); }, [params]);

  useEffect(() => {
    if (!id) return;
    api.get<Invoice>(`/invoices/${id}`)
      .then((res) => setInvoice(res.data))
      .catch((err) => {
        // A deleted invoice is not an error to toast over an empty page.
        if (isNotFound(err)) setMissing(true);
        else showApiError(err, "Failed to load invoice");
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-6 h-6 rounded-full border-2 border-[#c8a97e] border-t-transparent animate-spin" />
    </div>
  );

  if (missing || !invoice) {
    return <NotFoundPanel item="invoice" backHref="/invoices" backLabel="Back to invoices" />;
  }

  const next = NEXT_STATUS[invoice.status];

  return (
    <div className="max-w-3xl space-y-4">
      {/* Toolbar — hidden on print */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/invoices" className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Invoices
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {next ? (
            <button
              type="button"
              onClick={() => saveStatus(next.status)}
              disabled={savingStatus}
              className={`h-11 rounded-[9px] px-4 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 ${next.style}`}
            >
              {savingStatus ? "Saving…" : next.label}
            </button>
          ) : (
            <span className="inline-flex h-11 items-center rounded-[9px] bg-paid-soft px-4 text-sm font-semibold text-paid">
              Paid
            </span>
          )}
          <Link
            href={`/invoices/${invoice.id}/print`}
            target="_blank"
            className="flex h-11 items-center gap-2 rounded-[9px] border border-rule bg-paper px-4 text-sm font-semibold text-ink-soft transition-colors hover:text-ink"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a1 1 0 001-1v-4a1 1 0 00-1-1H9a1 1 0 00-1 1v4a1 1 0 001 1zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
            </svg>
            Print / Download
          </Link>
        </div>
      </div>

      {/* Invoice card */}
      <div id="invoice-print" className="bg-white border border-gray-100 rounded-2xl shadow-sm p-5 sm:p-8 space-y-8">

        {/* Top: number + status */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-7 h-7 rounded-lg bg-[#c8a97e] flex items-center justify-center">
                <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 7h18M3 12h18M3 17h10" />
                </svg>
              </div>
              <span className="text-sm font-semibold text-gray-400 tracking-wide">FreelanceManager</span>
            </div>
            <h1 className="text-2xl font-bold text-gray-900">{invoice.invoiceNumber}</h1>
          </div>
          <span className={`text-xs font-semibold px-3 py-1 rounded-full ${STATUS_COLORS[invoice.status]}`}>
            {STATUS_LABELS[invoice.status]}
          </span>
        </div>

        {/* Client + meta */}
        <div className="grid gap-6 sm:grid-cols-2 sm:gap-8">
          <div>
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">Bill to</p>
            <p className="font-semibold text-gray-900">{invoice.client?.fullName ?? "—"}</p>
            {invoice.client?.company && <p className="text-sm text-gray-500">{invoice.client.company}</p>}
            {invoice.client?.email && <p className="text-sm text-gray-500">{invoice.client.email}</p>}
            {invoice.client?.address && <p className="text-sm text-gray-500">{invoice.client.address}</p>}
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-400">Invoice date</span>
              <span className="text-gray-700">{new Date(invoice.createdAt).toLocaleDateString()}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-400">Due date</span>
              <span className="text-gray-700 font-medium">{new Date(invoice.dueDate).toLocaleDateString()}</span>
            </div>
            {invoice.project && (
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Project</span>
                <span className="text-gray-700">{invoice.project.title}</span>
              </div>
            )}
          </div>
        </div>

        {/* Items table */}
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Description</th>
                <th className="text-center px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Qty</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Unit price</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wide">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {invoice.items.map((item, idx) => (
                <tr key={idx}>
                  <td className="px-5 py-3.5 text-gray-900">{item.description}</td>
                  <td className="px-5 py-3.5 text-gray-500 text-center">{item.quantity}</td>
                  <td className="px-5 py-3.5 text-gray-500 text-right">{formatMoney(item.unitPrice)}</td>
                  <td className="px-5 py-3.5 font-medium text-gray-900 text-right">{formatMoney(item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Total */}
        <div className="flex justify-end">
          <div className="w-64 space-y-2">
            <div className="flex justify-between text-sm text-gray-500">
              <span>Subtotal</span>
              <span>{formatMoney(invoice.totalAmount)}</span>
            </div>
            <div className="flex justify-between font-semibold text-base border-t border-gray-100 pt-2">
              <span>Total</span>
              <span className="text-[#c8a97e]">{formatMoney(invoice.totalAmount)}</span>
            </div>
          </div>
        </div>

        {/* Notes */}
        {invoice.notes && (
          <div className="border-t border-gray-100 pt-6">
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1.5">Notes</p>
            <p className="text-sm text-gray-600 whitespace-pre-line">{invoice.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}
