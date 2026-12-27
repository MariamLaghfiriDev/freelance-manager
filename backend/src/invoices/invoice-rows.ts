import { InvoiceStatus } from './invoice.entity';
import {
  countByStatus,
  type StatusCountRow as Row,
  type StatusCounts as Counts,
} from '../common/utils/status-counts';

/**
 * The counts behind the invoices list's status tabs (roadmap 4.8).
 *
 * The same shape the projects list answers with, built the same way, so the
 * two lists can be drawn by the same components: a number for every status
 * including the empty ones, plus `all`.
 */
export type InvoiceStatusCountRow = Row<InvoiceStatus>;
export type InvoiceStatusCounts = Counts<InvoiceStatus>;

export function buildStatusCounts(
  rows: InvoiceStatusCountRow[],
): InvoiceStatusCounts {
  return countByStatus(Object.values(InvoiceStatus), rows);
}
