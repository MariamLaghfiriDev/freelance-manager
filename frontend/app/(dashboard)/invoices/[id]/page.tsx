"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import api from "@/lib/axios";
import { formatMoney } from "@/lib/format";
import { statusLabel, statusPill } from "@/lib/status";
import { isNotFound, showApiError } from "@/lib/api-error";
import { NotFoundPanel } from "@/components/not-found-panel";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  PageHeader,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from "@/components/page-header";
import { Ledger, LedgerRow } from "@/components/ledger";
import {
  InvoiceDocument,
  type InvoiceDocumentData,
} from "@/components/invoice-document";

/**
 * One invoice (roadmap 4.8, design/screens/Invoice.html).
 *
 * On a wide screen the other invoices sit beside this one, so you can walk
 * through them without going back to the list; on a phone there is only the
 * invoice and the way back. The document itself is shared with the print
 * view (components/invoice-document.tsx), so the page a client is shown and
 * the page they are sent are the same page.
 */

interface Invoice extends InvoiceDocumentData {
  id: string;
}

/** A row in the list beside the invoice. */
interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  status: string;
  totalAmount: number;
  currency: string;
  client: { fullName: string } | null;
}

/** How many of the others fit beside the invoice without becoming a list. */
const SIDE_LIST_LIMIT = 8;

/**
 * The one move each status can make, so an invoice can be moved along
 * without opening the editor. A paid invoice has nowhere left to go.
 */
const NEXT_STATUS: Record<
  string,
  { status: string; label: string; style: string } | undefined
> = {
  draft: { status: "sent", label: "Mark as sent", style: PRIMARY_BUTTON },
  sent: {
    status: "paid",
    label: "Mark as paid",
    style:
      "inline-flex h-11 shrink-0 items-center rounded-[9px] bg-paid px-4 text-[15px] font-semibold text-paper hover:opacity-90",
  },
  overdue: {
    status: "paid",
    label: "Mark as paid",
    style:
      "inline-flex h-11 shrink-0 items-center rounded-[9px] bg-paid px-4 text-[15px] font-semibold text-paper hover:opacity-90",
  },
};

/** Whole calendar days from today to a `YYYY-MM-DD` due date, in UTC. */
function daysUntil(dueDate: string): number {
  const due = Date.parse(`${String(dueDate).slice(0, 10)}T00:00:00Z`);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due - today) / 86400000);
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** Where this invoice has got to, in a sentence rather than a pill. */
function statusLine(invoice: Invoice): string {
  const left = daysUntil(invoice.dueDate);
  switch (invoice.status) {
    case "paid":
      return "Paid. Nothing left to collect.";
    case "overdue":
      return `Overdue by ${days(Math.max(1, -left))}.`;
    case "sent":
      if (left > 0) return `Sent. Due in ${days(left)}.`;
      return left === 0 ? "Sent. Due today." : `Sent. Due ${days(-left)} ago.`;
    default:
      return "Draft. Not sent to the client yet.";
  }
}

export default function InvoiceDetailPage({
  params,
}: PageProps<"/invoices/[id]">) {
  const router = useRouter();
  const [id, setId] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [others, setOthers] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmUnpaid, setConfirmUnpaid] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    params.then(({ id }) => setId(id));
  }, [params]);

  useEffect(() => {
    if (!id) return;
    api
      .get<Invoice>(`/invoices/${id}`)
      .then((res) => setInvoice(res.data))
      .catch((err) => {
        // A deleted invoice is not an error to toast over an empty page.
        if (isNotFound(err)) setMissing(true);
        else showApiError(err, "Failed to load invoice");
      })
      .finally(() => setLoading(false));
  }, [id]);

  // The list beside the invoice. A failure here costs navigation, not the
  // invoice, so it stays quiet rather than toasting over a page that loaded.
  useEffect(() => {
    if (!id) return;
    api
      .get<{ data: InvoiceRow[] }>("/invoices", {
        params: { page: 1, limit: SIDE_LIST_LIMIT },
      })
      .then((res) => setOthers(res.data.data))
      .catch(() => setOthers([]));
  }, [id]);

  /**
   * PATCH the status and keep the response, so the page never reloads. The
   * toast names the status that came back: "Mark as unpaid" asks for sent and
   * the API answers overdue when the due date has passed.
   */
  async function saveStatus(status: string) {
    if (!id) return;
    setSavingStatus(true);
    try {
      const res = await api.patch<Invoice>(`/invoices/${id}`, { status });
      setInvoice(res.data);
      setOthers((rows) =>
        rows.map((row) =>
          row.id === id ? { ...row, status: res.data.status } : row,
        ),
      );
      toast.success(`Invoice marked as ${statusLabel(res.data.status).toLowerCase()}`);
    } catch (err) {
      showApiError(err, "Failed to change the status");
    } finally {
      setSavingStatus(false);
      setConfirmUnpaid(false);
    }
  }

  async function handleDelete() {
    if (!id) return;
    setDeleting(true);
    try {
      await api.delete(`/invoices/${id}`);
      toast.success("Invoice deleted");
      router.push("/invoices");
    } catch (err) {
      showApiError(err, "Failed to delete invoice");
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
      </div>
    );
  }

  if (missing || !invoice) {
    return (
      <NotFoundPanel
        item="invoice"
        backHref="/invoices"
        backLabel="Back to invoices"
      />
    );
  }

  const next = NEXT_STATUS[invoice.status];
  // Paid is locked (roadmap 5.5): no Edit, no Delete, one way back.
  const paid = invoice.status === "paid";

  return (
    <div className="space-y-6">
      {/* Hidden on paper: printing this page rather than the print view
          still puts only the invoice on the sheet (globals.css).

          The header spans the page rather than sitting in the right column:
          the design puts a title at this corner too, but there it is the
          list's, and every other page in the app starts its h1 where the
          logo starts (4.4b). */}
      <div className="print:hidden">
        <PageHeader
          title={invoice.invoiceNumber}
          back={{ href: "/invoices", label: "Invoices" }}
          subtitle={
            <span className="flex flex-wrap items-center gap-2.5">
              <span className={statusPill(invoice.status)}>
                {statusLabel(invoice.status)}
              </span>
              <span>{statusLine(invoice)}</span>
            </span>
          }
          actions={
            <>
              {next && (
                <button
                  type="button"
                  onClick={() => saveStatus(next.status)}
                  disabled={savingStatus}
                  className={`${next.style} disabled:opacity-60`}
                >
                  {savingStatus ? "Saving…" : next.label}
                </button>
              )}
              {paid ? (
                <button
                  type="button"
                  onClick={() => setConfirmUnpaid(true)}
                  className={SECONDARY_BUTTON}
                >
                  Mark as unpaid
                </button>
              ) : (
                <Link
                  href={`/invoices/${invoice.id}/edit`}
                  className={SECONDARY_BUTTON}
                >
                  Edit
                </Link>
              )}
              <Link
                href={`/invoices/${invoice.id}/print`}
                target="_blank"
                className={SECONDARY_BUTTON}
              >
                Print
              </Link>
              {!paid && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex h-11 shrink-0 items-center rounded-[9px] border border-rule bg-paper px-4 text-[15px] font-semibold text-due hover:bg-due-soft"
                >
                  Delete
                </button>
              )}
            </>
          }
        />
      </div>

      <div className="flex flex-col gap-7 lg:flex-row lg:items-start">
        {/* The other invoices, beside this one, so you can walk through
            them. Hidden on phones: there the back link is the way out, and
            a list above the invoice would push it off the screen. */}
        <aside
          aria-label="Your invoices"
          className="hidden print:hidden lg:block lg:w-[300px] lg:shrink-0"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">All invoices</h2>
            <Link
              href="/invoices/new"
              className="inline-flex h-10 shrink-0 items-center rounded-[9px] bg-ink px-3.5 text-sm font-semibold text-paper hover:bg-ink/90"
            >
              New invoice
            </Link>
          </div>
          <div className="mt-4">
            <Ledger columns="1fr auto" mobileColumns="1fr auto" headings={[]}>
              {others.map((row) => (
                <LedgerRow
                  key={row.id}
                  href={`/invoices/${row.id}`}
                  current={row.id === invoice.id}
                >
                  <span className="min-w-0">
                    <span className="num block truncate font-semibold">
                      {row.invoiceNumber}
                    </span>
                    <span className="block truncate text-[13px] text-ink-soft">
                      {row.client?.fullName ?? "—"}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="num block font-semibold whitespace-nowrap">
                      {formatMoney(row.totalAmount, row.currency)}
                    </span>
                    <span className={`${statusPill(row.status)} mt-1`}>
                      {statusLabel(row.status)}
                    </span>
                  </span>
                </LedgerRow>
              ))}
            </Ledger>
          </div>
        </aside>

        {/* The document. White rather than `paper`: it is a sheet lying on
            the page, which is what the shadow says too. */}
        <article className="relative min-w-0 flex-1 overflow-hidden rounded-md bg-white px-5 py-8 shadow-[0_1px_0_var(--color-rule),0_30px_60px_-36px_rgba(27,37,80,.45)] sm:px-[52px] sm:py-12">
          <InvoiceDocument invoice={invoice} />
        </article>
      </div>

      {confirmUnpaid && (
        <ConfirmDialog
          title="Mark as unpaid"
          message={`${invoice.invoiceNumber} goes back to sent (overdue if its due date has passed) and can be edited and deleted again.`}
          confirmLabel="Mark as unpaid"
          busyLabel="Saving…"
          tone="neutral"
          busy={savingStatus}
          onCancel={() => setConfirmUnpaid(false)}
          onConfirm={() => saveStatus("sent")}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete invoice"
          message={`Delete ${invoice.invoiceNumber}? This can't be undone.`}
          busy={deleting}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}
