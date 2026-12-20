import { Client } from './client.entity';

/**
 * The extra two numbers the clients list shows next to each client
 * (roadmap 4.4): how many projects they have, and what they still owe.
 *
 * Both come from grouped aggregate queries rather than per-row lookups, so
 * one page of clients costs three queries however long it is. The merging
 * lives here, away from the query builders, because the fiddly parts are
 * plain data: a client with no projects has no row at all in the counts (not
 * a zero), and Postgres hands back COUNT and SUM as strings.
 */
export interface ClientListRow extends Client {
  projectCount: number;
  owed: number;
}

/** One `GROUP BY clientId` row, as the driver returns it. */
export interface ClientAggregateRow {
  clientId: string;
  value: string | number | null;
}

function toNumber(value: string | number | null | undefined): number {
  const n = typeof value === 'number' ? value : parseFloat(value ?? '0');
  return Number.isFinite(n) ? n : 0;
}

/** `clientId -> number`, with unparseable or missing values read as 0. */
export function aggregateMap(rows: ClientAggregateRow[]): Map<string, number> {
  return new Map(rows.map((r) => [r.clientId, toNumber(r.value)]));
}

/**
 * Hang the counts and totals on their clients. A client missing from either
 * map has none of that thing, which is 0 — never undefined, so the list can
 * format every cell the same way.
 */
export function buildClientRows(
  clients: Client[],
  projectCounts: Map<string, number>,
  owedTotals: Map<string, number>,
): ClientListRow[] {
  return clients.map((client) => ({
    ...client,
    projectCount: projectCounts.get(client.id) ?? 0,
    // Money: round to cents, so a SUM of decimals can't arrive as 179.99999.
    owed: Math.round((owedTotals.get(client.id) ?? 0) * 100) / 100,
  }));
}
