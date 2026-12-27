import { Wordmark } from "@/components/Logo";
import { formatDate, formatMoney, formatQuantity } from "@/lib/format";

/**
 * The invoice itself — the piece of paper a client keeps (roadmap 4.8,
 * design/screens/Invoice.html).
 *
 * One component for both places it appears: the invoice page and the print
 * view at `/invoices/[id]/print`. They used to be two hand-written documents
 * and had already drifted apart on the brand, the typeface and the date
 * format (4.4b had to repair all three); sharing the document means a change
 * to what an invoice says is one change.
 *
 * The caller owns the sheet around it: paper colour, padding, a shadow on
 * screen, A4 on paper.
 */

export interface InvoiceClient {
  fullName: string;
  company: string | null;
  email: string | null;
  phone?: string | null;
  address: string | null;
}

export interface InvoiceDocumentData {
  invoiceNumber: string;
  status: string;
  /** The invoice date: there is no issue-date column, `createdAt` is it. */
  createdAt: string;
  dueDate: string;
  totalAmount: number;
  /** The invoice's own currency, fixed when it was sent (roadmap 5.4). */
  currency: string;
  notes: string | null;
  client: InvoiceClient | null;
  project: { title: string } | null;
  items: {
    id?: string;
    description: string;
    quantity: number;
    unitPrice: number;
    total: number;
  }[];
}

/** Description / Qty / Unit price / Amount, as the design sets them out. */
const LINE_COLUMNS =
  "grid grid-cols-[1fr_auto] gap-3 sm:grid-cols-[1fr_60px_130px_130px]";

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-ink-soft">{label}</div>
      <div className="num mt-1 font-semibold">{children}</div>
    </div>
  );
}

export function InvoiceDocument({ invoice }: { invoice: InvoiceDocumentData }) {
  const paid = invoice.status === "paid";

  return (
    <>
      {/* Who this is from, and what it is */}
      <div className="flex flex-wrap justify-between gap-6">
        <div>
          <div className="font-display text-[28px] font-extrabold sm:text-[34px]">
            Invoice
          </div>
          <div className="num mt-0.5 text-ink-soft">{invoice.invoiceNumber}</div>
        </div>
        <div className="text-sm leading-relaxed text-ink-soft sm:text-right">
          <Wordmark className="text-[15px]" />
        </div>
      </div>

      {/* Who it is for, and when */}
      <div className="mt-9 grid gap-5 text-sm [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
        <div>
          <div className="text-ink-soft">Billed to</div>
          <div className="mt-1 font-semibold">{invoice.client?.fullName ?? "—"}</div>
          {invoice.client?.company && (
            <div className="text-ink-soft">{invoice.client.company}</div>
          )}
          {invoice.client?.email && (
            <div className="text-ink-soft">{invoice.client.email}</div>
          )}
          {invoice.client?.phone && (
            <div className="num text-ink-soft">{invoice.client.phone}</div>
          )}
          {invoice.client?.address && (
            <div className="whitespace-pre-line text-ink-soft">{invoice.client.address}</div>
          )}
        </div>
        {invoice.project && <Meta label="Project">{invoice.project.title}</Meta>}
        <Meta label="Invoice date">{formatDate(invoice.createdAt)}</Meta>
        <Meta label="Due">{formatDate(invoice.dueDate)}</Meta>
      </div>

      {/* What was done */}
      <div role="table" aria-label="Line items" className="mt-8 text-[15px]">
        <div
          role="row"
          className={`${LINE_COLUMNS} hidden border-b-2 border-ink pb-2.5 text-[13px] font-semibold text-ink-soft sm:grid`}
        >
          <span role="columnheader">Description</span>
          <span role="columnheader" className="text-right">Qty</span>
          <span role="columnheader" className="text-right">Unit price</span>
          <span role="columnheader" className="text-right">Amount</span>
        </div>
        {/* Phones have no room for four columns, so a line becomes its
            description with the sum that made it underneath. */}
        <div className="border-b-2 border-ink sm:hidden" />
        {invoice.items.map((item, i) => (
          <div
            role="row"
            key={item.id ?? i}
            className={`${LINE_COLUMNS} border-b border-ledger py-3.5`}
          >
            <span role="cell">
              {item.description}
              <span className="num mt-0.5 block text-[13px] text-ink-soft sm:hidden">
                {formatQuantity(item.quantity)} × {formatMoney(item.unitPrice, invoice.currency)}
              </span>
            </span>
            <span role="cell" className="num hidden text-right sm:block">
              {formatQuantity(item.quantity)}
            </span>
            <span role="cell" className="num hidden text-right sm:block">
              {formatMoney(item.unitPrice, invoice.currency)}
            </span>
            <span role="cell" className="num text-right font-semibold">
              {formatMoney(item.total, invoice.currency)}
            </span>
          </div>
        ))}
      </div>

      {/* What it comes to — and, beside it, whether it has been paid. The
          totals sit in a 260px column on the right, so the paper to their
          left is the one part of an invoice that is empty whatever it says:
          the only safe place to stamp. The design's own placement, high on
          the right, lands squarely on the due date. */}
      <div className="relative mt-6 flex justify-end">
        {paid && (
          <div
            aria-hidden="true"
            className="absolute top-1/2 left-0 hidden -translate-y-1/2 -rotate-12 rounded-[9px] border-4 border-paid bg-paper/80 px-[18px] py-1 font-display text-[40px] font-extrabold text-paid sm:block"
          >
            Paid
          </div>
        )}
        <div className="w-full sm:w-auto sm:min-w-[260px]">
          <div className="flex justify-between py-1.5 text-sm text-ink-soft">
            <span>Subtotal</span>
            <span className="num">{formatMoney(invoice.totalAmount, invoice.currency)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-t-2 border-ink pt-2.5">
            <span className="font-semibold">Total due</span>
            <span className="num font-display text-2xl font-extrabold sm:text-[30px]">
              {formatMoney(invoice.totalAmount, invoice.currency)}
            </span>
          </div>
        </div>
      </div>

      {invoice.notes && (
        <p className="mt-8 max-w-[520px] whitespace-pre-line text-sm leading-relaxed text-ink-soft">
          {invoice.notes}
        </p>
      )}

      {paid && (
        <>
          {/* A phone has no spare column beside the total, so there the
              stamp gets a line of its own at the foot of the invoice (the
              same fix the landing-page figure needed in 4.1). */}
          <div
            aria-hidden="true"
            className="mt-7 inline-block -rotate-3 rounded-[9px] border-4 border-paid px-4 py-0.5 font-display text-3xl font-extrabold text-paid sm:hidden"
          >
            Paid
          </div>
          {/* Both stamps are decoration; this is the fact. */}
          <p className="sr-only">This invoice is paid.</p>
        </>
      )}
    </>
  );
}
