import { InvoicesService } from './invoices.service';

describe('InvoicesService.calculateTotal', () => {
  it('sums quantity * unitPrice', () => {
    expect(
      InvoicesService.calculateTotal([
        { quantity: 2, unitPrice: 100 },
        { quantity: 1, unitPrice: 50.5 },
      ]),
    ).toBe(250.5);
  });

  it('rounds to cents (no floating point noise)', () => {
    expect(
      InvoicesService.calculateTotal([{ quantity: 3, unitPrice: 0.1 }]),
    ).toBe(0.3);
  });
});
