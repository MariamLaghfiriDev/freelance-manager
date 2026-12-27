import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ClientsService } from './clients.service';
import { Client } from './client.entity';
import { Project } from '../projects/project.entity';
import { Invoice, InvoiceStatus } from '../invoices/invoice.entity';

/**
 * A query builder that records what was asked of it.
 *
 * The three queries behind the clients list are what this test is about: a
 * search has to be case-insensitive across three columns, and the totals have
 * to be fenced to the signed-in user. Those live in the WHERE clauses, so the
 * builder keeps them instead of talking to a database.
 */
function fakeQb(result: unknown) {
  const calls: { sql: string; params: Record<string, unknown> }[] = [];
  const qb: Record<string, unknown> = { calls };
  for (const m of [
    'select',
    'addSelect',
    'groupBy',
    'addGroupBy',
    'orderBy',
    'skip',
    'take',
  ]) {
    qb[m] = jest.fn(() => qb);
  }
  for (const m of ['where', 'andWhere']) {
    qb[m] = jest.fn((sql: string, params: Record<string, unknown> = {}) => {
      calls.push({ sql, params });
      return qb;
    });
  }
  qb.getManyAndCount = jest.fn(() => Promise.resolve(result));
  qb.getRawMany = jest.fn(() => Promise.resolve(result));
  return qb as typeof qb & {
    calls: { sql: string; params: Record<string, unknown> }[];
  };
}

/** Everything the builder was asked for, as one string, for matching. */
const sqlOf = (qb: { calls: { sql: string }[] }) =>
  qb.calls.map((c) => c.sql).join(' AND ');
const paramsOf = (qb: { calls: { params: Record<string, unknown> }[] }) =>
  Object.assign({}, ...qb.calls.map((c) => c.params)) as Record<
    string,
    unknown
  >;

describe('ClientsService.findAll', () => {
  const row = (id: string, fullName: string) => ({ id, fullName }) as Client;

  let service: ClientsService;
  let clientQb: ReturnType<typeof fakeQb>;
  let projectQb: ReturnType<typeof fakeQb>;
  let invoiceQb: ReturnType<typeof fakeQb>;

  async function build(
    clients: Client[],
    projects: unknown[] = [],
    invoices: unknown[] = [],
  ) {
    clientQb = fakeQb([clients, clients.length]);
    projectQb = fakeQb(projects);
    invoiceQb = fakeQb(invoices);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClientsService,
        {
          provide: getRepositoryToken(Client),
          useValue: { createQueryBuilder: () => clientQb },
        },
        {
          provide: getRepositoryToken(Project),
          useValue: { createQueryBuilder: () => projectQb },
        },
        {
          provide: getRepositoryToken(Invoice),
          useValue: { createQueryBuilder: () => invoiceQb },
        },
      ],
    }).compile();
    service = module.get<ClientsService>(ClientsService);
  }

  it('returns each client with its project count and what it still owes', async () => {
    await build(
      [row('c1', 'Atlas Cafe'), row('c2', 'Nour Studio')],
      [
        { clientId: 'c1', value: '3' },
        { clientId: 'c2', value: '2' },
      ],
      [
        { clientId: 'c2', currency: 'MAD', total: '4200.00' },
        { clientId: 'c2', currency: 'EUR', total: '90' },
      ],
    );

    const result = await service.findAll('u1', { page: 1, limit: 20 });

    // Per currency, never added together (roadmap 5.4).
    expect(result.data.map((c) => [c.id, c.projectCount, c.owed])).toEqual([
      ['c1', 3, []],
      [
        'c2',
        2,
        [
          { currency: 'EUR', amount: 90 },
          { currency: 'MAD', amount: 4200 },
        ],
      ],
    ]);
    expect(invoiceQb.addGroupBy).toHaveBeenCalledWith('invoice.currency');
    expect(result).toMatchObject({
      total: 2,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
  });

  it('only totals the signed-in user own invoices, and only unpaid ones', async () => {
    await build([row('c1', 'Atlas Cafe')]);

    await service.findAll('u1', {});

    const sql = sqlOf(invoiceQb);
    expect(sql).toContain('invoice.userId = :userId');
    expect(sql).toContain('invoice.status IN (:...statuses)');
    const params = paramsOf(invoiceQb);
    expect(params.userId).toBe('u1');
    expect(params.statuses).toEqual([
      InvoiceStatus.SENT,
      InvoiceStatus.OVERDUE,
    ]);
  });

  it('counts only the signed-in user own projects', async () => {
    await build([row('c1', 'Atlas Cafe')]);

    await service.findAll('u1', {});

    expect(sqlOf(projectQb)).toContain('project.userId = :userId');
    expect(paramsOf(projectQb).userId).toBe('u1');
  });

  it('searches name, company and email case-insensitively', async () => {
    await build([row('c1', 'Atlas Cafe')]);

    await service.findAll('u1', { search: '  AtLaS  ' });

    const sql = sqlOf(clientQb);
    expect(sql).toContain('LOWER(client.fullName) LIKE :search');
    expect(sql).toContain('LOWER(client.company) LIKE :search');
    expect(sql).toContain('LOWER(client.email) LIKE :search');
    // Trimmed and lower-cased, and passed as a parameter rather than inlined.
    expect(paramsOf(clientQb).search).toBe('%atlas%');
  });

  it('does not filter when the search box is empty', async () => {
    await build([row('c1', 'Atlas Cafe')]);

    await service.findAll('u1', { search: '   ' });

    expect(sqlOf(clientQb)).not.toContain('LIKE');
  });

  it('skips the aggregate queries when the page is empty', async () => {
    await build([]);

    const result = await service.findAll('u1', { search: 'nobody' });

    expect(result.data).toEqual([]);
    expect(projectQb.getRawMany).not.toHaveBeenCalled();
    expect(invoiceQb.getRawMany).not.toHaveBeenCalled();
  });
});
