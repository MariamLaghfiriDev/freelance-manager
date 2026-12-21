/**
 * The top of every list page (roadmap 4.5).
 *
 * Clients and projects had the same header written twice and already drifting
 * — different title sizes, different button shapes. One component now, so a
 * change to the heading is a change everywhere.
 */
export function PageHeader({
  title,
  count,
  actions,
}: {
  title: string;
  /** Shown in grey beside the title. Omit where a count would be noise. */
  count?: number;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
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
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5">{actions}</div>
      )}
    </div>
  );
}

/** The two button shapes design/README.md gives, as classes both pages share. */
export const PRIMARY_BUTTON =
  "inline-flex h-11 shrink-0 items-center rounded-[9px] bg-ink px-4 text-[15px] font-semibold text-paper hover:bg-ink/90";

export const SECONDARY_BUTTON =
  "inline-flex h-11 shrink-0 items-center rounded-[9px] border border-rule bg-paper px-4 text-[15px] font-semibold text-ink hover:bg-ledger";
