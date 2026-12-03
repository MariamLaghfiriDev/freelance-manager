import { BadRequestException } from '@nestjs/common';

/** Throws 400 when both dates are set and the end is before the start. */
export function assertDateRange(
  start?: string | Date | null,
  end?: string | Date | null,
): void {
  if (start && end && new Date(end) < new Date(start)) {
    throw new BadRequestException('endDate must be on or after startDate');
  }
}
