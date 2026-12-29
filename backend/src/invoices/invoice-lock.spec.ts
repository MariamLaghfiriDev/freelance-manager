import { BadRequestException } from '@nestjs/common';
import { InvoiceStatus } from './invoice.entity';
import {
  assertDeletable,
  checkPatch,
  paidInvoicesBlock,
  PAID_LOCKED,
  PAID_NOT_DELETABLE,
} from './invoice-lock';

const { DRAFT, SENT, OVERDUE, PAID } = InvoiceStatus;

describe('paid invoice lock (roadmap 5.5)', () => {
  it.each([
    ['items', { items: [{ description: 'x', quantity: 1, unitPrice: 1 }] }],
    ['clientId', { clientId: 'c2' }],
    ['projectId', { projectId: null }],
    ['currency', { currency: 'EUR' }],
    ['dueDate', { dueDate: '2030-01-01' }],
    ['notes', { notes: 'changed' }],
    ['status + items', { status: SENT, items: [] }],
  ])('refuses a change to %s on a paid invoice', (_, dto) => {
    expect(() => checkPatch(PAID, dto)).toThrow(PAID_LOCKED);
  });

  it('sends a paid invoice back to sent, whichever unpaid status is asked for', () => {
    expect(checkPatch(PAID, { status: SENT })).toBe(SENT);
    expect(checkPatch(PAID, { status: OVERDUE })).toBe(SENT);
  });

  it('refuses paid -> draft', () => {
    expect(() => checkPatch(PAID, { status: DRAFT })).toThrow(
      BadRequestException,
    );
  });

  it('lets an empty or same-status PATCH through, and ignores undefined keys', () => {
    expect(checkPatch(PAID, {})).toBeUndefined();
    expect(checkPatch(PAID, { status: PAID })).toBe(PAID);
    expect(checkPatch(PAID, { notes: undefined, status: SENT })).toBe(SENT);
  });

  it('leaves draft, sent and overdue invoices editable', () => {
    for (const status of [DRAFT, SENT, OVERDUE]) {
      expect(checkPatch(status, { notes: 'x', items: [], status: PAID })).toBe(
        PAID,
      );
    }
  });

  it('a paid invoice cannot be deleted; others can', () => {
    expect(() => assertDeletable(PAID)).toThrow(PAID_NOT_DELETABLE);
    for (const status of [DRAFT, SENT, OVERDUE]) {
      expect(() => assertDeletable(status)).not.toThrow();
    }
  });

  it('a client or project with paid invoices says how many', () => {
    expect(() => paidInvoicesBlock('client', 0)).not.toThrow();
    expect(() => paidInvoicesBlock('client', 1)).toThrow(
      "This client has 1 paid invoice, and paid invoices can't be deleted. Mark it as unpaid first.",
    );
    expect(() => paidInvoicesBlock('project', 3)).toThrow(
      "This project has 3 paid invoices, and paid invoices can't be deleted. Mark them as unpaid first.",
    );
  });
});
