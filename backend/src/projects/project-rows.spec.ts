import { Project, ProjectStatus } from './project.entity';
import {
  buildProjectRows,
  buildStatusCounts,
  taskCountMap,
} from './project-rows';

const project = (id: string, title: string) => ({ id, title }) as Project;

describe('taskCountMap', () => {
  it('parses the strings Postgres returns', () => {
    const map = taskCountMap([{ projectId: 'p1', total: '8', done: '6' }]);
    expect(map.get('p1')).toEqual({ done: 6, total: 8 });
  });

  it('reads a null SUM (a project whose tasks are all open) as 0', () => {
    const map = taskCountMap([{ projectId: 'p1', total: '3', done: null }]);
    expect(map.get('p1')).toEqual({ done: 0, total: 3 });
  });
});

describe('buildProjectRows', () => {
  it('gives each project its own progress', () => {
    const rows = buildProjectRows(
      [project('p1', 'Brand site'), project('p2', 'Booking page')],
      new Map([
        ['p1', { done: 6, total: 8 }],
        ['p2', { done: 1, total: 5 }],
      ]),
    );
    expect(rows.map((r) => [r.id, r.doneTasks, r.totalTasks])).toEqual([
      ['p1', 6, 8],
      ['p2', 1, 5],
    ]);
  });

  it('a project with no tasks is 0 of 0, not undefined', () => {
    const [row] = buildProjectRows([project('p1', 'Empty')], new Map());
    expect(row.doneTasks).toBe(0);
    expect(row.totalTasks).toBe(0);
  });

  it('keeps the fields the list already showed', () => {
    const [row] = buildProjectRows(
      [{ id: 'p1', title: 'Menu redesign', budget: 1800 } as Project],
      new Map(),
    );
    expect(row.title).toBe('Menu redesign');
    expect(row.budget).toBe(1800);
  });
});

describe('buildStatusCounts', () => {
  it('counts each status and totals them into all', () => {
    const counts = buildStatusCounts([
      { status: ProjectStatus.PENDING, count: '1' },
      { status: ProjectStatus.IN_PROGRESS, count: '3' },
      { status: ProjectStatus.COMPLETED, count: '2' },
    ]);
    expect(counts).toEqual({
      all: 6,
      pending: 1,
      in_progress: 3,
      completed: 2,
      cancelled: 0,
    });
  });

  it('keeps a tab at 0 rather than dropping it', () => {
    const counts = buildStatusCounts([]);
    expect(counts).toEqual({
      all: 0,
      pending: 0,
      in_progress: 0,
      completed: 0,
      cancelled: 0,
    });
    // Every tab the UI draws has a number to show.
    for (const status of Object.values(ProjectStatus)) {
      expect(typeof counts[status]).toBe('number');
    }
  });
});
