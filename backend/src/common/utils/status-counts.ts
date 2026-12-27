/**
 * The counts a list's status tabs show (roadmap 4.5 for projects, 4.8 for
 * invoices).
 *
 * The counting is one `GROUP BY status` query per list; the stitching is
 * plain data, kept here where it can be tested without a database. Postgres
 * returns COUNT as a string, and a status nothing is in has no row at all
 * rather than a zero — so the shape has to be built from the enum, not from
 * what came back.
 */

/** One `GROUP BY status` row, as the driver returns it. */
export interface StatusCountRow<T extends string> {
  status: T;
  count: string | number | null;
}

/** Every status the tabs show, plus the "all" they add up to. */
export type StatusCounts<T extends string> = Record<T | 'all', number>;

export function toCount(value: string | number | null | undefined): number {
  const n = typeof value === 'number' ? value : parseInt(value ?? '0', 10);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Fill in a count for every status, and total them into `all`.
 *
 * Every status is present even at zero — a tab that disappears when it
 * empties is worse than one reading 0 — and `all` is the total, so the tabs
 * never have to add up the others themselves. A row for a status outside
 * `statuses` still counts towards `all`, because it is one of the records
 * the "All" tab lists.
 */
export function countByStatus<T extends string>(
  statuses: readonly T[],
  rows: StatusCountRow<T>[],
): StatusCounts<T> {
  const counts = statuses.reduce(
    (acc, status) => ({ ...acc, [status]: 0 }),
    {} as StatusCounts<T>,
  );
  counts.all = 0;
  for (const row of rows) {
    const n = toCount(row.count);
    counts[row.status] = n;
    counts.all += n;
  }
  return counts;
}
