import Link from "next/link";

/**
 * The list every page shows its records in (roadmap 4.5).
 *
 * design/README.md calls for ledger rows, not a grid of cards and not a
 * bordered table: a 2px `ink` rule on top, sentence-case column labels, 1px
 * rules between rows, and the whole row a link to the record. The clients
 * list was the first to be built this way and the projects list is the
 * second, so the shape lives here; 4.8 gives invoices the same.
 *
 * Columns differ per page, so they come in as grid templates — one for
 * phones, one from `md` up. They are set as custom properties because a
 * media query can't be expressed in an inline style; `.ledger-row` in
 * globals.css reads them.
 */

export interface LedgerHeading {
  label: string;
  align?: "left" | "right";
}

export function Ledger({
  columns,
  mobileColumns = "1fr auto",
  headings,
  children,
}: {
  /** `grid-template-columns` from `md` up, e.g. "2fr 2fr 90px 130px". */
  columns: string;
  /** The same for phones. Cells the page hides must be left out of this. */
  mobileColumns?: string;
  /** Empty for a list too narrow to label — the invoice page's side list. */
  headings: (string | LedgerHeading)[];
  children: React.ReactNode;
}) {
  return (
    <div
      className="border-t-2 border-ink"
      style={
        {
          "--ledger-cols": columns,
          "--ledger-cols-sm": mobileColumns,
        } as React.CSSProperties
      }
    >
      {/* Labels for the columns. They repeat what each row already says in
          context, so they are decoration — the rows carry their own meaning
          for anyone not seeing this. */}
      {headings.length > 0 && (
        <div
          className="ledger-row hidden border-b border-rule py-2.5 text-[13px] text-ink-soft md:grid"
          aria-hidden="true"
        >
          {headings.map((heading) => {
            const h = typeof heading === "string" ? { label: heading } : heading;
            return (
              <span key={h.label} className={h.align === "right" ? "text-right" : undefined}>
                {h.label}
              </span>
            );
          })}
        </div>
      )}
      {children}
    </div>
  );
}

/** One record. The whole row is the link, so there is nothing to mis-click. */
export function LedgerRow({
  href,
  current = false,
  children,
}: {
  href: string;
  /**
   * The record this list sits beside, as on the invoice page (4.8): it is
   * filled in and marked `aria-current`, so you can see which of them you
   * are looking at.
   */
  current?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`ledger-row border-b border-rule py-4 ${current ? "rounded-[10px] bg-paper px-3" : "hover:bg-paper"}`}
    >
      {children}
    </Link>
  );
}
