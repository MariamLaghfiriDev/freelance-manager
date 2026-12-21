import Link from "next/link";

/**
 * The top of every page (roadmap 4.5, extended for the record pages in 4.6).
 *
 * Clients and projects had the same header written twice and already drifting
 * — different title sizes, different button shapes. One component now, so a
 * change to the heading is a change everywhere.
 */
export function PageHeader({
  title,
  count,
  back,
  subtitle,
  actions,
}: {
  title: string;
  /** Shown in grey beside the title. Omit where a count would be noise. */
  count?: number;
  /** The way back, above the title, on a record's own page. */
  back?: { href: string; label: string };
  /** A line under the title: who it belongs to, when it runs, its status. */
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div>
      {back && (
        <Link
          href={back.href}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft transition-colors hover:text-ink"
        >
          <span aria-hidden="true">←</span>
          {back.label}
        </Link>
      )}
      <div
        // A subtitle makes the left side taller than the buttons, so they
        // align to the top; without one the list pages keep them centred.
        className={`flex flex-wrap justify-between gap-4 ${subtitle ? "items-start" : "items-center"} ${back ? "mt-2" : ""}`}
      >
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] sm:text-4xl">
            {title}
            {count !== undefined && (
              <>
                {" "}
                <span className="num align-baseline text-2xl font-medium text-ink-soft">
                  {count}
                </span>
              </>
            )}
          </h1>
          {subtitle && <div className="mt-2 text-ink-soft">{subtitle}</div>}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2.5">{actions}</div>
        )}
      </div>
    </div>
  );
}

/** The two button shapes design/README.md gives, as classes both pages share. */
export const PRIMARY_BUTTON =
  "inline-flex h-11 shrink-0 items-center rounded-[9px] bg-ink px-4 text-[15px] font-semibold text-paper hover:bg-ink/90";

export const SECONDARY_BUTTON =
  "inline-flex h-11 shrink-0 items-center rounded-[9px] border border-rule bg-paper px-4 text-[15px] font-semibold text-ink hover:bg-ledger";
