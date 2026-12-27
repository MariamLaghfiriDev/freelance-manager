"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/axios";
import { isNotFound, showApiError } from "@/lib/api-error";
import { InvoiceDocument, type InvoiceDocumentData } from "@/components/invoice-document";

/**
 * The invoice on A4 (roadmap 4.8).
 *
 * Nothing here but the invoice: this route is outside the (dashboard) group,
 * so there is no top bar and no tab bar to begin with, and the one button on
 * the page — "Print or save as PDF" — is screen-only. The document is the
 * same component the invoice page shows, so the brand, the typeface, the
 * dates and the Paid stamp cannot drift from what the app displays.
 *
 * The sheet is a real A4: `@page { size: A4; margin: 0 }` plus a 794px box
 * (210mm at 96dpi) carrying the page margin as its own padding, so what the
 * browser prints is what is on screen and a normal invoice lands on one page.
 */

interface Invoice extends InvoiceDocumentData {
  id: string;
}

export default function InvoicePrintPage({ params }: PageProps<"/invoices/[id]/print">) {
  const [id, setId] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    params.then(({ id }) => setId(id));
  }, [params]);

  useEffect(() => {
    if (!id) return;
    api
      .get<Invoice>(`/invoices/${id}`)
      .then((res) => setInvoice(res.data))
      .catch((err) => {
        if (isNotFound(err)) setMissing(true);
        else showApiError(err, "Failed to load invoice");
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-ledger">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
      </div>
    );
  }

  if (missing || !invoice) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-ledger px-6 text-center">
        <p className="text-ink-soft">This invoice doesn&apos;t exist or was deleted.</p>
        <Link href="/invoices" className="font-semibold text-ink hover:underline">
          Back to invoices
        </Link>
      </div>
    );
  }

  return (
    <>
      <style>{`
        /* A4 with no browser margins of its own: the sheet below carries
           them, so the printed page matches the screen exactly. */
        @page { size: A4; margin: 0; }
        @media print {
          html, body { background: #fff; }
          /* On paper the sheet IS the page: no card, no shadow, and no
             minimum height that could spill a short invoice onto a second
             sheet. */
          .sheet {
            box-shadow: none !important;
            margin: 0 !important;
            max-width: none !important;
            min-height: 0 !important;
          }
        }
      `}</style>

      <div className="min-h-screen bg-ledger print:bg-white">
        {/* Screen only: on paper a button is a grey rectangle. */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-paper px-4 py-3 sm:px-6">
          <Link
            href={`/invoices/${invoice.id}`}
            className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink"
          >
            <span aria-hidden="true">←</span>
            Back to invoice
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-11 items-center rounded-[9px] bg-ink px-4 text-[15px] font-semibold text-paper hover:bg-ink/90"
          >
            Print or save as PDF
          </button>
        </div>

        {/* The sheet: A4 at 96dpi is 794 x 1123px, and the padding is the
            page's margin, so the browser's own margin can be 0 and the
            printed page matches the screen. Narrower screens get the full
            width instead of a sheet sticking out sideways. */}
        <article className="sheet relative mx-auto w-full max-w-[794px] bg-white px-5 py-8 sm:my-6 sm:min-h-[1123px] sm:px-16 sm:py-16 sm:shadow-[0_18px_50px_-30px_rgba(27,37,80,.6)]">
          <InvoiceDocument invoice={invoice} />
        </article>
      </div>
    </>
  );
}
