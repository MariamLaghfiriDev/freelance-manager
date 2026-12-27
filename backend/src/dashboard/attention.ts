/**
 * What the dashboard asks you to deal with first (roadmap 4.3).
 *
 * Pure functions, so the ordering rules can be tested without a database.
 */
export interface OverdueInvoiceRow {
  id: string;
  invoiceNumber: string;
  client: string | null;
  amount: number;
  /** The invoice's own currency (roadmap 5.4). */
  currency: string;
  dueDate: string;
}

export interface EndingProjectRow {
  id: string;
  title: string;
  client: string | null;
  endDate: string;
  openTasks: number;
}

export type AttentionItem =
  | {
      kind: 'invoice';
      id: string;
      invoiceNumber: string;
      client: string | null;
      amount: number;
      currency: string;
      daysOverdue: number;
    }
  | {
      kind: 'project';
      id: string;
      title: string;
      client: string | null;
      endDate: string;
      daysLeft: number;
      openTasks: number;
    };

export const ATTENTION_LIMIT = 5;
/** A project is "ending soon" this many days before its end date. */
export const ENDING_SOON_DAYS = 7;

const DAY = 24 * 60 * 60 * 1000;

/** Whole days from `from` to `to`, both read as plain calendar dates. */
export function daysBetween(from: string | Date, to: string | Date): number {
  const day = (d: string | Date) => {
    const date =
      typeof d === 'string' ? new Date(`${d.slice(0, 10)}T00:00:00Z`) : d;
    return Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
    );
  };
  return Math.round((day(to) - day(from)) / DAY);
}

/**
 * The most urgent items first, invoices winning a tie.
 *
 * Urgency is "how late is it": days overdue for an invoice, days past the end
 * date for a project (so a deadline still ahead scores negative and sinks).
 */
export function buildAttention(
  invoices: OverdueInvoiceRow[],
  projects: EndingProjectRow[],
  today: Date = new Date(),
): AttentionItem[] {
  const items: { urgency: number; rank: number; item: AttentionItem }[] = [];

  for (const inv of invoices) {
    const daysOverdue = daysBetween(inv.dueDate, today);
    items.push({
      urgency: daysOverdue,
      rank: 0,
      item: {
        kind: 'invoice',
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        client: inv.client,
        amount: inv.amount,
        currency: inv.currency,
        daysOverdue,
      },
    });
  }

  for (const project of projects) {
    const daysLeft = daysBetween(today, project.endDate);
    items.push({
      urgency: -daysLeft,
      rank: 1,
      item: {
        kind: 'project',
        id: project.id,
        title: project.title,
        client: project.client,
        endDate: project.endDate,
        daysLeft,
        openTasks: project.openTasks,
      },
    });
  }

  return items
    .sort((a, b) => b.urgency - a.urgency || a.rank - b.rank)
    .slice(0, ATTENTION_LIMIT)
    .map((entry) => entry.item);
}
