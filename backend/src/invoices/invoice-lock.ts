import { BadRequestException } from '@nestjs/common';
import { InvoiceStatus } from './invoice.entity';

/**
 * A paid invoice is locked (roadmap 5.5): it is the record of money that
 * came in, so its lines, amounts, client, project, currency, due date and
 * notes stay as they were paid. The only way out is "Mark as unpaid", which
 * sends it back to sent (or overdue) and unlocks it. Pure functions, so the
 * rules are tested without a database.
 */
export const PAID_LOCKED =
  'This invoice is paid and locked. Mark it as unpaid to change it.';
export const PAID_NOT_DELETABLE =
  "A paid invoice can't be deleted. Mark it as unpaid first.";
export const PAID_ONLY_UNPAID =
  'A paid invoice can only be marked as unpaid (sent).';

const UNPAID = [InvoiceStatus.SENT, InvoiceStatus.OVERDUE];

/**
 * What a PATCH on an invoice in `current` status may do. Returns the status
 * to store, or throws a 400 that says why not. Overdue-vs-sent is settled
 * afterwards by refreshOverdue, which compares the due date in the database.
 */
export function checkPatch(
  current: InvoiceStatus,
  dto: object,
): InvoiceStatus | undefined {
  const sent = Object.entries(dto)
    .filter(([, value]) => value !== undefined)
    .map(([key]) => key);
  const status = (dto as { status?: InvoiceStatus }).status;
  if (current !== InvoiceStatus.PAID) return status;

  if (sent.some((key) => key !== 'status')) {
    throw new BadRequestException(PAID_LOCKED);
  }
  if (status === undefined || status === InvoiceStatus.PAID) return status;
  if (!UNPAID.includes(status)) {
    throw new BadRequestException(PAID_ONLY_UNPAID);
  }
  // Back to sent; refreshOverdue moves it on to overdue if it is late.
  return InvoiceStatus.SENT;
}

export function assertDeletable(status: InvoiceStatus): void {
  if (status === InvoiceStatus.PAID) {
    throw new BadRequestException(PAID_NOT_DELETABLE);
  }
}

/** Why a client or project with paid invoices can't be deleted. */
export function paidInvoicesBlock(
  what: 'client' | 'project',
  paidCount: number,
): void {
  if (paidCount === 0) return;
  const invoices =
    paidCount === 1 ? '1 paid invoice' : `${paidCount} paid invoices`;
  throw new BadRequestException(
    `This ${what} has ${invoices}, and paid invoices can't be deleted. Mark ${paidCount === 1 ? 'it' : 'them'} as unpaid first.`,
  );
}
