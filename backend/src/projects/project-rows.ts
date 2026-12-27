import { Project, ProjectStatus } from './project.entity';
import {
  countByStatus,
  toCount,
  type StatusCountRow as Row,
  type StatusCounts as Counts,
} from '../common/utils/status-counts';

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

/** One `GROUP BY status` row, and the shape the tabs read (4.8 shares both
 *  with the invoices list through common/utils/status-counts). */
export type StatusCountRow = Row<ProjectStatus>;
export type StatusCounts = Counts<ProjectStatus>;

export function taskCountMap(
  rows: TaskCountRow[],
): Map<string, { done: number; total: number }> {
  return new Map(
    rows.map((r) => [
      r.projectId,
      { done: toCount(r.done), total: toCount(r.total) },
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

/** The tab counts for the projects list. */
export function buildStatusCounts(rows: StatusCountRow[]): StatusCounts {
  return countByStatus(Object.values(ProjectStatus), rows);
}
