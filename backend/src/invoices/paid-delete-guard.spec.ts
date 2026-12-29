import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ClientsService } from '../clients/clients.service';
import { ProjectsService } from '../projects/projects.service';
import { Client } from '../clients/client.entity';
import { Project } from '../projects/project.entity';
import { Invoice, InvoiceStatus } from './invoice.entity';

/**
 * Roadmap 5.5: deleting a client (CASCADE) or a project (SET NULL) would
 * delete or change its paid invoices, so either is refused while it has any.
 */
describe('deleting what paid invoices hang on', () => {
  const invoices = { count: jest.fn() };
  const clients = { findOne: jest.fn(), remove: jest.fn() };
  const projects = { findOne: jest.fn(), remove: jest.fn() };
  const asRepo = <T extends object>(r: object) => r as unknown as Repository<T>;

  const clientsService = new ClientsService(
    asRepo<Client>(clients),
    asRepo<Project>(projects),
    asRepo<Invoice>(invoices),
  );
  const projectsService = new ProjectsService(
    asRepo<Project>(projects),
    asRepo({}),
    asRepo({}),
    asRepo<Invoice>(invoices),
    clientsService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    clients.findOne.mockResolvedValue({ id: 'c1' });
    projects.findOne.mockResolvedValue({ id: 'p1', budget: null });
  });

  it('refuses a client with paid invoices, counting only this user and paid ones', async () => {
    invoices.count.mockResolvedValue(2);
    await expect(clientsService.remove('u1', 'c1')).rejects.toThrow(
      'This client has 2 paid invoices',
    );
    expect(invoices.count).toHaveBeenCalledWith({
      where: { userId: 'u1', clientId: 'c1', status: InvoiceStatus.PAID },
    });
    expect(clients.remove).not.toHaveBeenCalled();
  });

  it('deletes a client without paid invoices', async () => {
    invoices.count.mockResolvedValue(0);
    await clientsService.remove('u1', 'c1');
    expect(clients.remove).toHaveBeenCalled();
  });

  it('refuses a project with a paid invoice', async () => {
    invoices.count.mockResolvedValue(1);
    await expect(projectsService.remove('u1', 'p1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(invoices.count).toHaveBeenCalledWith({
      where: { userId: 'u1', projectId: 'p1', status: InvoiceStatus.PAID },
    });
    expect(projects.remove).not.toHaveBeenCalled();
  });

  it('deletes a project without paid invoices', async () => {
    invoices.count.mockResolvedValue(0);
    await projectsService.remove('u1', 'p1');
    expect(projects.remove).toHaveBeenCalled();
  });
});
