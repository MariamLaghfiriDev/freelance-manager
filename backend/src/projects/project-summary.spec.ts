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
        'MAD',
        8400,
        [{ currency: 'MAD', invoiced: '4200.00', paid: '1200.00' }],
        { total: '325.50' },
        tasks,
      ),
    ).toEqual({
      currency: 'MAD',
      budget: 8400,
      invoiced: 4200,
      paid: 1200,
      expenses: 325.5,
      openTasks: 3,
      doneTasks: 3,
      otherCurrencies: [],
    });
  });

  it('measures only the project currency against the budget, and lists the rest', () => {
    const s = buildSummary(
      'MAD',
      10000,
      [
        { currency: 'USD', invoiced: '300.00', paid: '0' },
        { currency: 'MAD', invoiced: '5000.00', paid: '1500.00' },
        { currency: 'EUR', invoiced: '120.5', paid: '120.5' },
        { currency: 'GBP', invoiced: '0', paid: '0' }, // drafts only
      ],
      null,
      [],
    );
    expect(s.invoiced).toBe(5000);
    expect(s.paid).toBe(1500);
    expect(s.otherCurrencies).toEqual([
      { currency: 'EUR', invoiced: 120.5, paid: 120.5 },
      { currency: 'USD', invoiced: 300, paid: 0 },
    ]);
  });

  it('a project with invoices only in other currencies has 0 against its budget', () => {
    const s = buildSummary(
      'EUR',
      500,
      [{ currency: 'MAD', invoiced: '900', paid: '0' }],
      null,
      [],
    );
    expect(s.invoiced).toBe(0);
    expect(s.otherCurrencies).toEqual([
      { currency: 'MAD', invoiced: 900, paid: 0 },
    ]);
  });

  it('anything not done is open, whatever the status is called', () => {
    const s = buildSummary('MAD', null, [], null, [
      { status: 'todo', count: '1' },
      { status: 'in_progress', count: '4' },
    ]);
    expect(s.openTasks).toBe(5);
    expect(s.doneTasks).toBe(0);
  });

  it('keeps "no budget" as null, not 0', () => {
    // 0 would make every bar read as fully spent.
    expect(buildSummary('MAD', null, [], null, []).budget).toBeNull();
    expect(buildSummary('MAD', 0, [], null, []).budget).toBe(0);
  });

  it('a project with nothing on it is all zeros', () => {
    expect(buildSummary('MAD', null, [], null, [])).toEqual({
      currency: 'MAD',
      budget: null,
      invoiced: 0,
      paid: 0,
      expenses: 0,
      openTasks: 0,
      doneTasks: 0,
      otherCurrencies: [],
    });
  });
});
