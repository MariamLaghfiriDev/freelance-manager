"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import { isNotFound, showApiError } from "@/lib/api-error";
import { NotFoundPanel } from "@/components/not-found-panel";
import { EditorInvoice, InvoiceEditor } from "@/components/invoice-editor";

/**
 * Editing an invoice (roadmap 4.7), the same editor as `/invoices/new`.
 *
 * The invoice is loaded here rather than inside the editor so the editor can
 * build its whole form — including what counts as an unsaved change — from
 * values it has on its first render.
 */
export default function EditInvoicePage({ params }: PageProps<"/invoices/[id]/edit">) {
  const [id, setId] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<EditorInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    params.then(({ id }) => setId(id));
  }, [params]);

  useEffect(() => {
    if (!id) return;
    api
      .get<EditorInvoice>(`/invoices/${id}`)
      .then((res) => setInvoice(res.data))
      .catch((err) => {
        if (isNotFound(err)) setMissing(true);
        else showApiError(err, "Failed to load invoice");
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
      </div>
    );
  }

  if (missing || !invoice) {
    return (
      <NotFoundPanel item="invoice" backHref="/invoices" backLabel="Back to invoices" />
    );
  }

  // Paid is locked (roadmap 5.5). The invoice page hides Edit, but this
  // address can still be typed or bookmarked: say why, and where to go.
  if (invoice.status === "paid") {
    return (
      <div className="mx-auto max-w-md rounded-[14px] border border-rule bg-paper p-8 text-center">
        <h1 className="text-lg font-semibold text-ink">
          {invoice.invoiceNumber} is paid and locked
        </h1>
        <p className="mt-2 text-sm text-ink-soft">
          A paid invoice is the record of money received, so it can&apos;t be
          edited. If it was marked as paid by mistake, mark it as unpaid on the
          invoice page first.
        </p>
        <Link
          href={`/invoices/${invoice.id}`}
          className="mt-5 inline-flex h-11 items-center rounded-[9px] bg-ink px-4 text-sm font-semibold text-paper transition-opacity hover:opacity-90"
        >
          Back to the invoice
        </Link>
      </div>
    );
  }

  return <InvoiceEditor invoice={invoice} />;
}
