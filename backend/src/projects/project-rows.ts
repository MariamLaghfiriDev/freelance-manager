import { Project, ProjectStatus } from './project.entity';

/**
 * The numbers the projects list shows beside each project (roadmap 4.5):
 * how many of its tasks are done, and how many there are.
 *
 * As with the clients list, the counting is one grouped query and the
 * stitching is plain data, kept here where it can be tested without a
 * database. Postgres returns COUNT and SUM as strings, and a project with
 * no tasks has no row at all rather than a zero.
 */
export interface ProjectListRow extends Project {
  doneTasks: number;
  totalTasks: number;
}

/** One `GROUP BY projectId` row, as the driver returns it. */
export interface TaskCountRow {
  projectId: string;
  total: string | number | null;
  done: string | number | null;
}

/** One `GROUP BY status` row. */
export interface StatusCountRow {
  status: ProjectStatus;
  count: string | number | null;
}

/** Every status the tabs show, plus the "all" they add up to. */
export type StatusCounts = Record<ProjectStatus | 'all', number>;

function toNumber(value: string | number | null | undefined): number {
  const n = typeof value === 'number' ? value : parseInt(value ?? '0', 10);
  return Number.isFinite(n) ? n : 0;
}

export function taskCountMap(
  rows: TaskCountRow[],
): Map<string, { done: number; total: number }> {
  return new Map(
    rows.map((r) => [
      r.projectId,
      { done: toNumber(r.done), total: toNumber(r.total) },
    ]),
  );
}

/** Hang the task counts on their projects; no tasks means 0, never undefined. */
export function buildProjectRows(
  projects: Project[],
  counts: Map<string, { done: number; total: number }>,
): ProjectListRow[] {
  return projects.map((project) => {
    const c = counts.get(project.id);
    return {
      ...project,
      doneTasks: c?.done ?? 0,
      totalTasks: c?.total ?? 0,
    };
  });
}

/**
 * The tab counts. Every status is present even at zero — a tab that
 * disappears when it empties is worse than one reading 0 — and `all` is the
 * total, so the tabs never have to add up the others themselves.
 */
export function buildStatusCounts(rows: StatusCountRow[]): StatusCounts {
  const counts = Object.values(ProjectStatus).reduce(
    (acc, status) => ({ ...acc, [status]: 0 }),
    {} as StatusCounts,
  );
  counts.all = 0;
  for (const row of rows) {
    const n = toNumber(row.count);
    counts[row.status] = n;
    counts.all += n;
  }
  return counts;
}
