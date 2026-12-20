import { Client } from './client.entity';
import { aggregateMap, buildClientRows } from './client-rows';

const client = (id: string, fullName: string) => ({ id, fullName }) as Client;

describe('aggregateMap', () => {
  it('parses the strings Postgres returns for COUNT and SUM', () => {
    const map = aggregateMap([
      { clientId: 'a', value: '3' },
      { clientId: 'b', value: '180.50' },
    ]);
    expect(map.get('a')).toBe(3);
    expect(map.get('b')).toBe(180.5);
  });

  it('reads a missing or unparseable total as 0', () => {
    const map = aggregateMap([
      { clientId: 'a', value: null },
      { clientId: 'b', value: 'not a number' },
    ]);
    expect(map.get('a')).toBe(0);
    expect(map.get('b')).toBe(0);
  });
});

describe('buildClientRows', () => {
  it('attaches each client its own count and total', () => {
    const rows = buildClientRows(
      [client('a', 'Atlas Cafe'), client('b', 'Nour Studio')],
      new Map([
        ['a', 3],
        ['b', 2],
      ]),
      new Map([
        ['a', 180],
        ['b', 4200],
      ]),
    );
    expect(rows.map((r) => [r.id, r.projectCount, r.owed])).toEqual([
      ['a', 3, 180],
      ['b', 2, 4200],
    ]);
  });

  it('gives a client with nothing aggregated a 0, not undefined', () => {
    const [row] = buildClientRows(
      [client('a', 'Riad Amane')],
      new Map(),
      new Map(),
    );
    expect(row.projectCount).toBe(0);
    expect(row.owed).toBe(0);
  });

  it('keeps the client fields the list already showed', () => {
    const [row] = buildClientRows(
      [
        {
          id: 'a',
          fullName: 'Dar Lkhir',
          email: 'info@darlkhir.org',
        } as Client,
      ],
      new Map(),
      new Map(),
    );
    expect(row.fullName).toBe('Dar Lkhir');
    expect(row.email).toBe('info@darlkhir.org');
  });

  it('rounds a summed total to cents', () => {
    const [row] = buildClientRows(
      [client('a', 'Oasis Fitness')],
      new Map(),
      new Map([['a', 179.99999999]]),
    );
    expect(row.owed).toBe(180);
  });
});
