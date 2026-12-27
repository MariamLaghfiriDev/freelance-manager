import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateInvoiceItemDto } from './create-invoice-item.dto';

const quantityOk = async (quantity: unknown) =>
  (
    await validate(
      plainToInstance(CreateInvoiceItemDto, {
        description: 'Work',
        quantity,
        unitPrice: 100,
      }),
    )
  ).length === 0;

describe('CreateInvoiceItemDto.quantity (roadmap 5.3)', () => {
  it.each([1, 2, 1.5, 0.25, 0.01, 99_999_999.99])('accepts %p', async (q) => {
    expect(await quantityOk(q)).toBe(true);
  });

  it.each([0, -1, 1.234, 100_000_000, '1.5', null])('refuses %p', async (q) => {
    expect(await quantityOk(q)).toBe(false);
  });
});
