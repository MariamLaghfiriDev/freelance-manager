import { toTotals } from './money-totals';

describe('toTotals', () => {
  it('one entry per currency, never added across currencies', () => {
    expect(
      toTotals([
        { currency: 'MAD', total: '1500.00' },
        { currency: 'EUR', total: '200.5' },
      ]),
    ).toEqual([
      { currency: 'EUR', amount: 200.5 },
      { currency: 'MAD', amount: 1500 },
    ]);
  });

  it('merges repeated currencies to the cent and drops zeros', () => {
    expect(
      toTotals([
        { currency: 'MAD', total: '0.1' },
        { currency: 'MAD', total: 0.2 },
        { currency: 'USD', total: '0' },
        { currency: 'GBP', total: null },
      ]),
    ).toEqual([{ currency: 'MAD', amount: 0.3 }]);
  });

  it('nothing is an empty list', () => {
    expect(toTotals([])).toEqual([]);
  });
});
