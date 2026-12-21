"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { formatDate, formatMoney } from "@/lib/format";
import { statusColors, statusLabel } from "@/lib/status";
import { isNotFound, showApiError } from "@/lib/api-error";
import { NotFoundPanel } from "@/components/not-found-panel";
import { Wordmark } from "@/components/Logo";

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
      toast.success(`Invoice marked as ${statusLabel(status).toLowerCase()}`);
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
      <div className="w-6 h-6 rounded-full border-2 border-ink border-t-transparent animate-spin" />
    </div>
  );

  if (missing || !invoice) {
    return <NotFoundPanel item="invoice" backHref="/invoices" backLabel="Back to invoices" />;
  }

  const next = NEXT_STATUS[invoice.status];

  return (
    <div className="space-y-4">
      {/* Page header — hidden on print. The h1 lives out here at container
          width so it starts where the logo does, like every other page
          (4.4b); the document below is the narrow part. */}
      <div className="print:hidden">
        <Link href="/invoices" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft transition-colors hover:text-ink">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Invoices
        </Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <h1 className="num font-display text-[28px] font-bold tracking-[-0.02em] sm:text-4xl">
            {invoice.invoiceNumber}
          </h1>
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
            href={`/invoices/${invoice.id}/edit`}
            className="flex h-11 items-center rounded-[9px] border border-rule bg-paper px-4 text-sm font-semibold text-ink hover:bg-ledger"
          >
            Edit
          </Link>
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
      </div>

      {/* Invoice card */}
      {/* The document itself stays narrow, centred in the page container
          rather than narrowing it (4.4b). */}
      <div id="invoice-print" className="mx-auto w-full max-w-4xl space-y-8 rounded-2xl border border-rule bg-paper p-5 shadow-sm sm:p-8">

        {/* Top: number + status */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Wordmark className="mb-1 text-[15px]" />
            <p className="num font-display text-2xl font-bold text-ink">{invoice.invoiceNumber}</p>
          </div>
          <span className={`${statusColors(invoice.status)} rounded-full px-3 py-1 text-xs font-semibold`}>
            {statusLabel(invoice.status)}
          </span>
        </div>

        {/* Client + meta */}
        <div className="grid gap-6 sm:grid-cols-2 sm:gap-8">
          <div>
            <p className="text-xs font-medium text-ink-soft uppercase tracking-wide mb-2">Bill to</p>
            <p className="font-semibold text-ink">{invoice.client?.fullName ?? "—"}</p>
            {invoice.client?.company && <p className="text-sm text-ink-soft">{invoice.client.company}</p>}
            {invoice.client?.email && <p className="text-sm text-ink-soft">{invoice.client.email}</p>}
            {invoice.client?.address && <p className="text-sm text-ink-soft">{invoice.client.address}</p>}
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-ink-soft">Invoice date</span>
              <span className="text-ink">{formatDate(invoice.createdAt)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-ink-soft">Due date</span>
              <span className="text-ink font-medium">{formatDate(invoice.dueDate)}</span>
            </div>
            {invoice.project && (
              <div className="flex justify-between text-sm">
                <span className="text-ink-soft">Project</span>
                <span className="text-ink">{invoice.project.title}</span>
              </div>
            )}
          </div>
        </div>

        {/* Items table */}
        <div className="overflow-x-auto rounded-xl border border-rule">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="bg-ledger border-b border-rule">
                <th className="text-left px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Description</th>
                <th className="text-center px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Qty</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Unit price</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-ink-soft uppercase tracking-wide">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {invoice.items.map((item, idx) => (
                <tr key={idx}>
                  <td className="px-5 py-3.5 text-ink">{item.description}</td>
                  <td className="px-5 py-3.5 text-ink-soft text-center">{item.quantity}</td>
                  <td className="px-5 py-3.5 text-ink-soft text-right">{formatMoney(item.unitPrice)}</td>
                  <td className="px-5 py-3.5 font-medium text-ink text-right">{formatMoney(item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Total */}
        <div className="flex justify-end">
          <div className="w-64 space-y-2">
            <div className="flex justify-between text-sm text-ink-soft">
              <span>Subtotal</span>
              <span>{formatMoney(invoice.totalAmount)}</span>
            </div>
            <div className="flex justify-between font-semibold text-base border-t border-rule pt-2">
              <span>Total</span>
              <span className="text-ink">{formatMoney(invoice.totalAmount)}</span>
            </div>
          </div>
        </div>

        {/* Notes */}
        {invoice.notes && (
          <div className="border-t border-rule pt-6">
            <p className="text-xs font-medium text-ink-soft uppercase tracking-wide mb-1.5">Notes</p>
            <p className="text-sm text-ink-soft whitespace-pre-line">{invoice.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}
