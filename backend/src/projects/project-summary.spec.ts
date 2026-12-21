import { buildSummary, money } from './project-summary';

describe('money', () => {
  it('rounds a summed decimal to the cent', () => {
    expect(money('179.99999999')).toBe(180);
    expect(money('25.5')).toBe(25.5);
  });

  it('reads a missing SUM as 0', () => {
    expect(money(null)).toBe(0);
    expect(money(undefined)).toBe(0);
    expect(money('nonsense')).toBe(0);
  });
});

describe('buildSummary', () => {
  const tasks = [
    { status: 'todo', count: '2' },
    { status: 'in_progress', count: '1' },
    { status: 'done', count: '3' },
  ];

  it('adds up the money and splits the tasks', () => {
    expect(
      buildSummary(
        8400,
        { total: '4200.00' },
        { total: '1200.00' },
        { total: '325.50' },
        tasks,
      ),
    ).toEqual({
      budget: 8400,
      invoiced: 4200,
      paid: 1200,
      expenses: 325.5,
      openTasks: 3,
      doneTasks: 3,
    });
  });

  it('anything not done is open, whatever the status is called', () => {
    const s = buildSummary(null, null, null, null, [
      { status: 'todo', count: '1' },
      { status: 'in_progress', count: '4' },
    ]);
    expect(s.openTasks).toBe(5);
    expect(s.doneTasks).toBe(0);
  });

  it('keeps "no budget" as null, not 0', () => {
    // 0 would make every bar read as fully spent.
    expect(buildSummary(null, null, null, null, []).budget).toBeNull();
    expect(buildSummary(0, null, null, null, []).budget).toBe(0);
  });

  it('a project with nothing on it is all zeros', () => {
    expect(buildSummary(null, null, null, null, [])).toEqual({
      budget: null,
      invoiced: 0,
      paid: 0,
      expenses: 0,
      openTasks: 0,
      doneTasks: 0,
    });
  });
});
