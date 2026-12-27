import { Client } from './client.entity';
import { aggregateMap, buildClientRows, owedMap } from './client-rows';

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
        ['a', [{ currency: 'MAD', amount: 180 }]],
        ['b', [{ currency: 'EUR', amount: 4200 }]],
      ]),
    );
    expect(rows.map((r) => [r.id, r.projectCount, r.owed])).toEqual([
      ['a', 3, [{ currency: 'MAD', amount: 180 }]],
      ['b', 2, [{ currency: 'EUR', amount: 4200 }]],
    ]);
  });

  it('gives a client with nothing aggregated a 0 and an empty owed list', () => {
    const [row] = buildClientRows(
      [client('a', 'Riad Amane')],
      new Map(),
      new Map(),
    );
    expect(row.projectCount).toBe(0);
    expect(row.owed).toEqual([]);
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
});

describe('owedMap', () => {
  it('keeps each currency apart, per client, rounded to the cent', () => {
    const map = owedMap([
      { clientId: 'a', currency: 'MAD', total: '179.99999999' },
      { clientId: 'a', currency: 'EUR', total: '50' },
      { clientId: 'b', currency: 'MAD', total: '10.5' },
    ]);
    expect(map.get('a')).toEqual([
      { currency: 'EUR', amount: 50 },
      { currency: 'MAD', amount: 180 },
    ]);
    expect(map.get('b')).toEqual([{ currency: 'MAD', amount: 10.5 }]);
  });
});
