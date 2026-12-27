import { BadRequestException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InvoicesService } from './invoices.service';
import { Invoice, InvoiceStatus } from './invoice.entity';
import { ClientsService } from '../clients/clients.service';
import { ProjectsService } from '../projects/projects.service';

/** Roadmap 5.4: an invoice keeps the currency it was created in. */
describe('InvoicesService currency', () => {
  let saved: Partial<Invoice>[];
  let updates: Partial<Invoice>[];
  let stored: Partial<Invoice>;
  let project: { clientId: string; currency: string } | null;

  const qb = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawOne: jest.fn(() => Promise.resolve({ max: null })),
  };
  const manager = {
    create: (_: unknown, data: Partial<Invoice>) => data,
    save: jest.fn((data: Partial<Invoice> | Partial<Invoice>[]) => {
      if (!Array.isArray(data)) saved.push(data);
      return Promise.resolve({ ...data, id: 'inv1' });
    }),
    createQueryBuilder: () => qb,
    delete: jest.fn(),
    update: jest.fn((_e: unknown, _w: unknown, data: Partial<Invoice>) => {
      updates.push(data);
      return Promise.resolve();
    }),
  };
  const dataSource = {
    transaction: (fn: (m: typeof manager) => Promise<unknown>) => fn(manager),
  } as unknown as DataSource;
  const repo = {
    findOne: jest.fn(() => Promise.resolve(stored)),
  } as unknown as Repository<Invoice>;
  const clients = {
    findOne: jest.fn(() => Promise.resolve({})),
  } as unknown as ClientsService;
  const projects = {
    findOne: jest.fn(() => Promise.resolve(project)),
  } as unknown as ProjectsService;
  const service = new InvoicesService(repo, dataSource, clients, projects);

  const items = [{ description: 'Work', quantity: 1, unitPrice: 100 }];
  const base = { clientId: 'c1', dueDate: '2027-01-31', items } as never;

  beforeEach(() => {
    saved = [];
    updates = [];
    project = null;
    stored = { id: 'inv1', status: InvoiceStatus.DRAFT, currency: 'MAD' };
  });

  it('takes the account setting when nothing else says', async () => {
    await service.create('u1', base, 'EUR');
    expect(saved[0].currency).toBe('EUR');
  });

  it("takes the project's currency over the account's", async () => {
    project = { clientId: 'c1', currency: 'USD' };
    await service.create(
      'u1',
      { ...(base as object), projectId: 'p1' } as never,
      'EUR',
    );
    expect(saved[0].currency).toBe('USD');
  });

  it('takes the currency asked for over both', async () => {
    project = { clientId: 'c1', currency: 'USD' };
    await service.create(
      'u1',
      { ...(base as object), projectId: 'p1', currency: 'GBP' } as never,
      'EUR',
    );
    expect(saved[0].currency).toBe('GBP');
  });

  it('changes the currency of a draft', async () => {
    await service.update('u1', 'inv1', { currency: 'EUR' });
    expect(updates[0].currency).toBe('EUR');
  });

  it.each([InvoiceStatus.SENT, InvoiceStatus.OVERDUE, InvoiceStatus.PAID])(
    'refuses to change the currency of a %s invoice',
    async (status) => {
      stored = { ...stored, status };
      await expect(
        service.update('u1', 'inv1', { currency: 'EUR' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(updates).toEqual([]);
    },
  );

  it('lets a sent invoice be saved with the currency it already has', async () => {
    stored = { ...stored, status: InvoiceStatus.SENT };
    await service.update('u1', 'inv1', { currency: 'MAD', notes: 'x' });
    expect(updates[0].notes).toBe('x');
  });
});
