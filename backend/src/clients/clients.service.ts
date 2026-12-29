import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from './client.entity';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { Project } from '../projects/project.entity';
import { Invoice, InvoiceStatus } from '../invoices/invoice.entity';
import { PaginatedResult } from '../common/dto/pagination.dto';
import { paidInvoicesBlock } from '../invoices/invoice-lock';
import { ClientListQueryDto } from '../common/dto/list-query.dto';
import {
  aggregateMap,
  buildClientRows,
  owedMap,
  type ClientAggregateRow,
  type ClientCurrencySumRow,
  type ClientListRow,
} from './client-rows';

/** What "still owed" means: invoiced, not yet paid. */
const OWED_STATUSES = [InvoiceStatus.SENT, InvoiceStatus.OVERDUE];

@Injectable()
export class ClientsService {
  constructor(
    @InjectRepository(Client)
    private clientsRepository: Repository<Client>,
    @InjectRepository(Project)
    private projectsRepository: Repository<Project>,
    @InjectRepository(Invoice)
    private invoicesRepository: Repository<Invoice>,
  ) {}

  create(userId: string, dto: CreateClientDto): Promise<Client> {
    const client = this.clientsRepository.create({ ...dto, userId });
    return this.clientsRepository.save(client);
  }

  /**
   * One page of clients, each with its project count and what it still owes
   * (roadmap 4.4), optionally narrowed by a search term.
   *
   * The aggregates are two grouped queries over the ids on this page, not one
   * pair per row. Both carry `userId` themselves: a client only ever belongs
   * to one user, but the money shown must come from this user's own invoices
   * and nothing else, so the filter is stated rather than inferred.
   */
  async findAll(
    userId: string,
    query: ClientListQueryDto,
  ): Promise<PaginatedResult<ClientListRow>> {
    const { page = 1, limit = 20 } = query;
    const search = query.search?.trim();

    const qb = this.clientsRepository
      .createQueryBuilder('client')
      .where('client.userId = :userId', { userId });

    if (search) {
      // LOWER on both sides, so "atlas" finds "Atlas Café" whatever the
      // database collation does. The term is a parameter, never interpolated.
      qb.andWhere(
        '(LOWER(client.fullName) LIKE :search' +
          ' OR LOWER(client.company) LIKE :search' +
          ' OR LOWER(client.email) LIKE :search)',
        { search: `%${search.toLowerCase()}%` },
      );
    }

    const [clients, total] = await qb
      .orderBy('client.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const ids = clients.map((c) => c.id);
    const [projectRows, owedRows] = await Promise.all([
      this.projectCounts(userId, ids),
      this.owedTotals(userId, ids),
    ]);

    return {
      data: buildClientRows(
        clients,
        aggregateMap(projectRows),
        owedMap(owedRows),
      ),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /** Projects per client, for the given clients and this user only. */
  private projectCounts(
    userId: string,
    clientIds: string[],
  ): Promise<ClientAggregateRow[]> {
    if (clientIds.length === 0) return Promise.resolve([]);
    return this.projectsRepository
      .createQueryBuilder('project')
      .select('project.clientId', 'clientId')
      .addSelect('COUNT(*)', 'value')
      .where('project.userId = :userId', { userId })
      .andWhere('project.clientId IN (:...clientIds)', { clientIds })
      .groupBy('project.clientId')
      .getRawMany<ClientAggregateRow>();
  }

  /**
   * Sent and overdue invoice totals per client and currency, for this user
   * only. Never summed across currencies (roadmap 5.4).
   */
  private owedTotals(
    userId: string,
    clientIds: string[],
  ): Promise<ClientCurrencySumRow[]> {
    if (clientIds.length === 0) return Promise.resolve([]);
    return this.invoicesRepository
      .createQueryBuilder('invoice')
      .select('invoice.clientId', 'clientId')
      .addSelect('invoice.currency', 'currency')
      .addSelect('SUM(invoice.totalAmount)', 'total')
      .where('invoice.userId = :userId', { userId })
      .andWhere('invoice.clientId IN (:...clientIds)', { clientIds })
      .andWhere('invoice.status IN (:...statuses)', { statuses: OWED_STATUSES })
      .groupBy('invoice.clientId')
      .addGroupBy('invoice.currency')
      .getRawMany<ClientCurrencySumRow>();
  }

  async findOne(userId: string, id: string): Promise<Client> {
    const client = await this.clientsRepository.findOne({
      where: { id, userId },
    });
    if (!client) throw new NotFoundException(`Client ${id} not found`);
    return client;
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateClientDto,
  ): Promise<Client> {
    const client = await this.findOne(userId, id);
    Object.assign(client, dto);
    return this.clientsRepository.save(client);
  }

  async remove(userId: string, id: string): Promise<void> {
    const client = await this.findOne(userId, id);
    // Deleting a client takes its invoices with it (ON DELETE CASCADE), so a
    // client with paid invoices would be a way round their lock (5.5).
    paidInvoicesBlock(
      'client',
      await this.invoicesRepository.count({
        where: { userId, clientId: id, status: InvoiceStatus.PAID },
      }),
    );
    await this.clientsRepository.remove(client);
  }
}
