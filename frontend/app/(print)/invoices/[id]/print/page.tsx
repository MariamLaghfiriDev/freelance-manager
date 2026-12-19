"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import { formatMoney } from "@/lib/format";
import { showApiError } from "@/lib/api-error";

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

const STATUS_LABELS: Record<string, string> = { draft: "Draft", sent: "Sent", paid: "Paid", overdue: "Overdue" };
const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  // The tones from lib/status.ts, as hex: this page is plain CSS on paper.
  draft:   { bg: "#e9edf4", text: "#4a5478" },
  sent:    { bg: "#f3dc6b", text: "#1b2550" },
  paid:    { bg: "#dcefe6", text: "#0f6a49" },
  overdue: { bg: "#f8e6d8", text: "#9a4512" },
};



function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

export default function InvoicePrintPage({ params }: PageProps<"/invoices/[id]/print">) {
  const [id, setId] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { params.then(({ id }) => setId(id)); }, [params]);

  useEffect(() => {
    if (!id) return;
    api.get<Invoice>(`/invoices/${id}`)
      .then((res) => setInvoice(res.data))
      .catch((err) => showApiError(err, "Failed to load invoice"))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh" }}>
      <div style={{
        width: 24, height: 24, borderRadius: "50%",
        border: "2px solid #1b2550", borderTopColor: "transparent",
        animation: "spin 0.7s linear infinite",
      }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );

  if (!invoice) return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, height: "100vh", color: "#4a5478", fontSize: 14 }}>
      <p>This invoice doesn&apos;t exist or was deleted.</p>
      <Link href="/invoices" style={{ color: "#1b2550", fontWeight: 600 }}>Back to invoices</Link>
    </div>
  );

  const status = STATUS_COLORS[invoice.status] ?? STATUS_COLORS.draft;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        @page {
          size: A4;
          margin: 0;
        }

        html, body {
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          background: #f5f4f2;
          color: #1a1a1a;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        .toolbar {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          padding: 16px 24px;
          background: #fff;
          border-bottom: 1px solid #e5e7eb;
        }

        @media print {
          .toolbar { display: none; }
          html, body { background: white; }
          .page {
            box-shadow: none !important;
            margin: 0 !important;
            border-radius: 0 !important;
            max-width: 100% !important;
          }
          .inner { padding: 18mm 22mm !important; }
          .footer { padding: 14px 22mm !important; }
        }

        .btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 13px;
          font-weight: 500;
          padding: 8px 16px;
          border-radius: 8px;
          border: 1px solid #e5e7eb;
          background: white;
          color: #374151;
          cursor: pointer;
          text-decoration: none;
          transition: background 0.15s, border-color 0.15s;
        }
        .btn:hover { background: #f9fafb; border-color: #d1d5db; }
        .btn-accent {
          background: #1b2550;
          border-color: #1b2550;
          color: white;
        }
        .btn-accent:hover { background: #b8935f; border-color: #b8935f; }

        .page {
          background: white;
          width: 100%;
          max-width: 794px;
          margin: 24px auto;
          border-radius: 12px;
          box-shadow: 0 4px 24px rgba(0,0,0,0.08);
          overflow: hidden;
        }

        .accent-bar {
          height: 5px;
          background: linear-gradient(90deg, #1b2550, #4a5478);
        }

        .inner {
          padding: 40px 48px;
        }

        /* Header */
        .header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 36px;
        }
        .brand {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .brand-icon {
          width: 32px;
          height: 32px;
          background: #1b2550;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .brand-name {
          font-size: 14px;
          font-weight: 600;
          color: #6b7280;
          letter-spacing: 0.02em;
        }
        .invoice-title {
          text-align: right;
        }
        .invoice-title h1 {
          font-size: 28px;
          font-weight: 700;
          color: #111827;
          letter-spacing: -0.5px;
          line-height: 1;
          margin-bottom: 6px;
        }
        .invoice-number {
          font-size: 13px;
          color: #9ca3af;
          font-weight: 500;
        }

        /* Status badge */
        .status-badge {
          display: inline-block;
          font-size: 11px;
          font-weight: 600;
          padding: 3px 10px;
          border-radius: 999px;
          margin-top: 6px;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }

        /* Divider */
        .divider {
          height: 1px;
          background: #f3f4f6;
          margin: 28px 0;
        }

        /* Metadata row */
        .meta-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 32px;
          margin-bottom: 32px;
        }
        .meta-label {
          font-size: 10px;
          font-weight: 600;
          color: #9ca3af;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          margin-bottom: 10px;
        }
        .client-name {
          font-size: 16px;
          font-weight: 700;
          color: #111827;
          margin-bottom: 4px;
        }
        .client-detail {
          font-size: 13px;
          color: #6b7280;
          line-height: 1.6;
        }
        .meta-field {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 7px 0;
          border-bottom: 1px solid #f9fafb;
          font-size: 13px;
        }
        .meta-field-label { color: #9ca3af; font-weight: 500; }
        .meta-field-value { color: #374151; font-weight: 600; }
        .meta-field-value.accent { color: #1b2550; }

        /* Table */
        table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 24px;
        }
        thead tr {
          border-bottom: 2px solid #1b2550;
        }
        thead th {
          font-size: 10px;
          font-weight: 700;
          color: #9ca3af;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          padding: 0 0 10px 0;
          text-align: left;
        }
        thead th:not(:first-child) { text-align: right; }
        tbody tr {
          border-bottom: 1px solid #f3f4f6;
        }
        tbody td {
          font-size: 13px;
          color: #374151;
          padding: 11px 0;
          vertical-align: top;
        }
        tbody td:not(:first-child) { text-align: right; }
        tbody td:first-child { font-weight: 500; color: #111827; max-width: 260px; }
        tbody td.muted { color: #9ca3af; }

        /* Totals */
        .totals {
          display: flex;
          justify-content: flex-end;
          margin-top: 8px;
        }
        .totals-inner {
          width: 220px;
        }
        .totals-row {
          display: flex;
          justify-content: space-between;
          font-size: 13px;
          padding: 5px 0;
          color: #6b7280;
        }
        .totals-total {
          display: flex;
          justify-content: space-between;
          font-size: 16px;
          font-weight: 700;
          color: #111827;
          border-top: 2px solid #1b2550;
          margin-top: 8px;
          padding-top: 10px;
        }
        .totals-total span:last-child { color: #1b2550; }

        /* Notes */
        .notes-section {
          margin-top: 28px;
          padding: 16px 20px;
          background: #fafaf9;
          border-radius: 8px;
          border-left: 3px solid #1b2550;
        }
        .notes-label {
          font-size: 10px;
          font-weight: 700;
          color: #9ca3af;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          margin-bottom: 6px;
        }
        .notes-text {
          font-size: 13px;
          color: #6b7280;
          line-height: 1.6;
          white-space: pre-line;
        }

        /* Footer */
        .footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 16px 48px;
          background: #fafaf9;
          border-top: 1px solid #f3f4f6;
        }
        .footer-brand {
          font-size: 12px;
          font-weight: 600;
          color: #1b2550;
        }
        .footer-date {
          font-size: 11px;
          color: #d1d5db;
        }
      `}</style>

      {/* Toolbar — screen only */}
      <div className="toolbar">
        <a href={`/invoices/${invoice.id}`} className="btn">
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to invoice
        </a>
        <button onClick={() => window.print()} className="btn btn-accent">
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a1 1 0 001-1v-4a1 1 0 00-1-1H9a1 1 0 00-1 1v4a1 1 0 001 1zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
          </svg>
          Print / Save PDF
        </button>
      </div>

      {/* Invoice page */}
      <div className="page">
        <div className="accent-bar" />
        <div className="inner">

          {/* Header */}
          <div className="header">
            <div className="brand">
              <div className="brand-icon">
                <svg width="16" height="16" fill="none" stroke="white" strokeWidth={2.2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 7h18M3 12h18M3 17h10" />
                </svg>
              </div>
              <span className="brand-name">FreelanceManager</span>
            </div>
            <div className="invoice-title">
              <h1>Invoice</h1>
              <div className="invoice-number">{invoice.invoiceNumber}</div>
              <div>
                <span className="status-badge" style={{ background: status.bg, color: status.text }}>
                  {STATUS_LABELS[invoice.status]}
                </span>
              </div>
            </div>
          </div>

          <div className="divider" />

          {/* Meta: client + details */}
          <div className="meta-row">
            <div>
              <div className="meta-label">Bill to</div>
              <div className="client-name">{invoice.client?.fullName ?? "—"}</div>
              {invoice.client?.company  && <div className="client-detail">{invoice.client.company}</div>}
              {invoice.client?.email    && <div className="client-detail">{invoice.client.email}</div>}
              {invoice.client?.address  && <div className="client-detail">{invoice.client.address}</div>}
            </div>
            <div>
              <div className="meta-label">Details</div>
              <div className="meta-field">
                <span className="meta-field-label">Invoice date</span>
                <span className="meta-field-value">{fmtDate(invoice.createdAt)}</span>
              </div>
              <div className="meta-field">
                <span className="meta-field-label">Due date</span>
                <span className="meta-field-value accent">{fmtDate(invoice.dueDate)}</span>
              </div>
              {invoice.project && (
                <div className="meta-field">
                  <span className="meta-field-label">Project</span>
                  <span className="meta-field-value">{invoice.project.title}</span>
                </div>
              )}
            </div>
          </div>

          {/* Items table */}
          <table>
            <thead>
              <tr>
                <th style={{ width: "50%" }}>Description</th>
                <th style={{ width: "10%" }}>Qty</th>
                <th style={{ width: "20%" }}>Unit price</th>
                <th style={{ width: "20%" }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item, i) => (
                <tr key={i}>
                  <td>{item.description}</td>
                  <td className="muted">{item.quantity}</td>
                  <td className="muted">{formatMoney(item.unitPrice)}</td>
                  <td style={{ fontWeight: 600, color: "#111827" }}>{formatMoney(item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className="totals">
            <div className="totals-inner">
              <div className="totals-row">
                <span>Subtotal</span>
                <span>{formatMoney(invoice.totalAmount)}</span>
              </div>
              <div className="totals-total">
                <span>Total</span>
                <span>{formatMoney(invoice.totalAmount)}</span>
              </div>
            </div>
          </div>

          {/* Notes */}
          {invoice.notes && (
            <div className="notes-section">
              <div className="notes-label">Notes</div>
              <div className="notes-text">{invoice.notes}</div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="footer">
          <span className="footer-brand">FreelanceManager</span>
          <span className="footer-date">Generated on {fmtDate(new Date().toISOString())}</span>
        </div>
      </div>
    </>
  );
}
