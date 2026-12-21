/**
 * What a project has cost and earned (roadmap 4.6).
 *
 * The project page's budget bar needs five numbers that live in four tables,
 * so they are counted server-side in one request rather than by pulling
 * every invoice, expense and task into the browser. The arithmetic is here,
 * away from the queries, because the rounding and the "what counts as
 * invoiced" rule are the parts worth testing.
 */
export interface ProjectSummary {
  budget: number | null;
  /** Everything billed: sent, overdue and paid. A draft is not a bill yet. */
  invoiced: number;
  paid: number;
  expenses: number;
  openTasks: number;
  doneTasks: number;
}

/** A `SUM(...)` as the driver returns it. */
export type SumRow = { total: string | number | null } | null | undefined;

/** A `GROUP BY status` count row. */
export interface TaskStatusRow {
  status: string;
  count: string | number | null;
}

/** Money to the cent: a SUM of decimals can arrive as 179.99999999. */
export function money(value: string | number | null | undefined): number {
  const n = typeof value === 'number' ? value : parseFloat(value ?? '0');
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function count(value: string | number | null | undefined): number {
  const n = typeof value === 'number' ? value : parseInt(value ?? '0', 10);
  return Number.isFinite(n) ? n : 0;
}

export function buildSummary(
  budget: number | null | undefined,
  invoiced: SumRow,
  paid: SumRow,
  expenses: SumRow,
  tasks: TaskStatusRow[],
): ProjectSummary {
  let openTasks = 0;
  let doneTasks = 0;
  for (const row of tasks) {
    const n = count(row.count);
    if (row.status === 'done') doneTasks += n;
    else openTasks += n;
  }
  return {
    // A project without a budget has none — not 0, which would read as
    // "budgeted nothing" and make every bar 100% full.
    budget: typeof budget === 'number' ? money(budget) : null,
    invoiced: money(invoiced?.total),
    paid: money(paid?.total),
    expenses: money(expenses?.total),
    openTasks,
    doneTasks,
  };
}
