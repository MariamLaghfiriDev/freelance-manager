import { buildStatusCounts } from './invoice-rows';
import { InvoiceStatus } from './invoice.entity';
import { countByStatus } from '../common/utils/status-counts';

describe('buildStatusCounts (invoices)', () => {
  it('counts each status and totals them into all', () => {
    expect(
      buildStatusCounts([
        { status: InvoiceStatus.DRAFT, count: '2' },
        { status: InvoiceStatus.SENT, count: '1' },
        { status: InvoiceStatus.PAID, count: '3' },
        { status: InvoiceStatus.OVERDUE, count: '1' },
      ]),
    ).toEqual({ all: 7, draft: 2, sent: 1, paid: 3, overdue: 1 });
  });

  it('keeps a tab at 0 rather than dropping it', () => {
    const counts = buildStatusCounts([
      { status: InvoiceStatus.PAID, count: 4 },
    ]);
    expect(counts).toEqual({ all: 4, draft: 0, sent: 0, paid: 4, overdue: 0 });
    // Every tab the list draws has a number to show.
    for (const status of Object.values(InvoiceStatus)) {
      expect(typeof counts[status]).toBe('number');
    }
  });

  it('answers all zeros for a user with no invoices', () => {
    expect(buildStatusCounts([])).toEqual({
      all: 0,
      draft: 0,
      sent: 0,
      paid: 0,
      overdue: 0,
    });
  });

  it('reads the driver’s string counts as numbers', () => {
    const counts = buildStatusCounts([
      { status: InvoiceStatus.SENT, count: '12' },
    ]);
    expect(counts.sent).toBe(12);
    expect(counts.all).toBe(12);
  });
});

describe('countByStatus', () => {
  it('treats a missing or unreadable count as 0', () => {
    expect(
      countByStatus(Object.values(InvoiceStatus), [
        { status: InvoiceStatus.DRAFT, count: null },
        { status: InvoiceStatus.SENT, count: 'not a number' },
      ]),
    ).toEqual({ all: 0, draft: 0, sent: 0, paid: 0, overdue: 0 });
  });

  it('still totals a status outside the tabs into all', () => {
    // The "All" tab lists every invoice, whatever the tabs beside it cover.
    const counts = countByStatus(
      [InvoiceStatus.DRAFT, InvoiceStatus.SENT],
      [
        { status: InvoiceStatus.DRAFT, count: '1' },
        { status: InvoiceStatus.PAID, count: '2' },
      ],
    );
    expect(counts.all).toBe(3);
    expect(counts.draft).toBe(1);
  });
});
