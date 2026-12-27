/**
 * Money from invoices in different currencies is never added together
 * (roadmap 5.4): a total is one amount per currency.
 */
export interface MoneyTotal {
  currency: string;
  amount: number;
}

/** A `SUM(...) GROUP BY currency` row, as the driver returns it. */
export interface CurrencySumRow {
  currency: string;
  total: string | number | null;
}

const toCents = (value: string | number | null | undefined): number => {
  const n = typeof value === 'number' ? value : parseFloat(value ?? '0');
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

/**
 * One entry per currency, rounded to the cent, alphabetical so the order is
 * stable. Rows for the same currency are merged; currencies that come to
 * zero are left out, so "nothing owed" is an empty list.
 */
export function toTotals(rows: CurrencySumRow[]): MoneyTotal[] {
  const cents = new Map<string, number>();
  for (const row of rows) {
    cents.set(
      row.currency,
      (cents.get(row.currency) ?? 0) + toCents(row.total),
    );
  }
  return [...cents]
    .filter(([, c]) => c !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, c]) => ({ currency, amount: c / 100 }));
}
