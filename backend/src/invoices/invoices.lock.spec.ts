import { BadRequestException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InvoicesService } from './invoices.service';
import { Invoice, InvoiceStatus } from './invoice.entity';
import { ClientsService } from '../clients/clients.service';
import { ProjectsService } from '../projects/projects.service';

/** Roadmap 5.5, through the service: nothing is written for a locked invoice. */
describe('InvoicesService paid lock', () => {
  let stored: Partial<Invoice>;
  const manager = {
    delete: jest.fn(),
    save: jest.fn(),
    create: jest.fn((_: unknown, d: unknown) => d),
    update: jest.fn(),
  };
  const dataSource = {
    transaction: (fn: (m: typeof manager) => Promise<unknown>) => fn(manager),
  } as unknown as DataSource;
  const repo = {
    findOne: jest.fn(() => Promise.resolve(stored)),
    remove: jest.fn(),
  };
  const service = new InvoicesService(
    repo as unknown as Repository<Invoice>,
    dataSource,
    { findOne: jest.fn() } as unknown as ClientsService,
    { findOne: jest.fn() } as unknown as ProjectsService,
  );
  let refresh: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    stored = { id: 'i1', status: InvoiceStatus.PAID, currency: 'MAD' };
    refresh = jest
      .spyOn(service, 'refreshOverdue')
      .mockResolvedValue(undefined);
  });

  it('refuses new lines on a paid invoice and writes nothing', async () => {
    await expect(
      service.update('u1', 'i1', {
        items: [{ description: 'More', quantity: 1, unitPrice: 5 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.delete).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('marks a paid invoice as unpaid: sent, then the overdue check runs', async () => {
    await service.update('u1', 'i1', { status: InvoiceStatus.OVERDUE });
    expect(manager.update).toHaveBeenCalledWith(
      Invoice,
      { id: 'i1', userId: 'u1' },
      { status: InvoiceStatus.SENT },
    );
    expect(refresh).toHaveBeenCalledWith('u1');
  });

  it('does not run the overdue check for an ordinary edit', async () => {
    stored = { ...stored, status: InvoiceStatus.SENT };
    await service.update('u1', 'i1', { notes: 'x' });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refuses to delete a paid invoice', async () => {
    await expect(service.remove('u1', 'i1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it('deletes it once it is unpaid again', async () => {
    stored = { ...stored, status: InvoiceStatus.SENT };
    await service.remove('u1', 'i1');
    expect(repo.remove).toHaveBeenCalledWith(stored);
  });
});
