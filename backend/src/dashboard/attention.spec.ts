import {
  ATTENTION_LIMIT,
  buildAttention,
  daysBetween,
  type EndingProjectRow,
  type OverdueInvoiceRow,
} from './attention';

const TODAY = new Date('2026-12-19T10:30:00Z');

const invoice = (
  invoiceNumber: string,
  dueDate: string,
  amount = 100,
): OverdueInvoiceRow => ({
  id: `inv-${invoiceNumber}`,
  invoiceNumber,
  client: 'Atlas Café',
  amount,
  currency: 'MAD',
  dueDate,
});

const project = (
  title: string,
  endDate: string,
  openTasks = 2,
): EndingProjectRow => ({
  id: `proj-${title}`,
  title,
  client: 'Nour Studio',
  endDate,
  openTasks,
});

describe('daysBetween', () => {
  it('counts whole calendar days, ignoring the time of day', () => {
    expect(daysBetween('2026-12-14', TODAY)).toBe(5);
    expect(daysBetween(TODAY, '2026-12-22')).toBe(3);
    expect(daysBetween('2026-12-19', TODAY)).toBe(0);
  });

  it('is negative when the date is still ahead', () => {
    expect(daysBetween('2026-12-25', TODAY)).toBe(-6);
  });

  it('reads a full timestamp as its date', () => {
    expect(daysBetween('2026-12-14T23:59:59.000Z', TODAY)).toBe(5);
  });
});

describe('buildAttention', () => {
  it('reports how overdue an invoice is', () => {
    const [item] = buildAttention(
      [invoice('INV-2026-011', '2026-12-14', 180)],
      [],
      TODAY,
    );
    expect(item).toEqual({
      kind: 'invoice',
      id: 'inv-INV-2026-011',
      invoiceNumber: 'INV-2026-011',
      client: 'Atlas Café',
      amount: 180,
      currency: 'MAD',
      daysOverdue: 5,
    });
  });

  it('reports how long a project has left, negative once it has passed', () => {
    const items = buildAttention(
      [],
      [project('Ends Friday', '2026-12-22'), project('Late', '2026-12-16')],
      TODAY,
    );
    // Sorted by urgency, so the one that has overrun leads.
    expect(items.map((i) => (i.kind === 'project' ? i.title : null))).toEqual([
      'Late',
      'Ends Friday',
    ]);
    expect(items.map((i) => i.kind === 'project' && i.daysLeft)).toEqual([
      -3, 3,
    ]);
  });

  it('puts the most urgent first: late beats soon', () => {
    const items = buildAttention(
      [invoice('INV-1', '2026-12-18'), invoice('INV-2', '2026-12-01')],
      [
        project('Due next week', '2026-12-24'),
        project('Overran', '2026-12-10'),
      ],
      TODAY,
    );
    expect(
      items.map((i) => (i.kind === 'invoice' ? i.invoiceNumber : i.title)),
    ).toEqual([
      'INV-2', // 18 days overdue
      'Overran', // 9 days past its end date
      'INV-1', // 1 day overdue
      'Due next week', // still 5 days away
    ]);
  });

  it('breaks a tie in favour of the invoice', () => {
    const items = buildAttention(
      [invoice('INV-3', '2026-12-17')],
      [project('Same lateness', '2026-12-17')],
      TODAY,
    );
    expect(items.map((i) => i.kind)).toEqual(['invoice', 'project']);
  });

  it('never returns more than five items', () => {
    const items = buildAttention(
      Array.from({ length: 6 }, (_, i) => invoice(`INV-${i}`, '2026-12-01')),
      Array.from({ length: 4 }, (_, i) => project(`P${i}`, '2026-12-02')),
      TODAY,
    );
    expect(items).toHaveLength(ATTENTION_LIMIT);
  });

  it('is empty when nothing is late or ending', () => {
    expect(buildAttention([], [], TODAY)).toEqual([]);
  });
});
