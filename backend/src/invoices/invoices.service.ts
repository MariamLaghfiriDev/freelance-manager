import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Invoice, InvoiceStatus } from './invoice.entity';
import { InvoiceItem } from './invoice-item.entity';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { UpdateInvoiceDto } from './dto/update-invoice.dto';
import { CreateInvoiceItemDto } from './dto/create-invoice-item.dto';
import { ClientsService } from '../clients/clients.service';
import { ProjectsService } from '../projects/projects.service';
import { lineAmount, roundMoney } from '../common/utils/money';
import { DEFAULT_CURRENCY } from '../common/currency/currency';
import { assertDeletable, checkPatch } from './invoice-lock';
import { Project } from '../projects/project.entity';
import { PaginatedResult } from '../common/dto/pagination.dto';
import { InvoiceListQueryDto } from '../common/dto/list-query.dto';
import {
  buildStatusCounts,
  type InvoiceStatusCountRow,
  type InvoiceStatusCounts,
} from './invoice-rows';

/** The list answers with the tab counts alongside the page of rows (4.8). */
export interface InvoiceListResult extends PaginatedResult<Invoice> {
  statusCounts: InvoiceStatusCounts;
}

@Injectable()
export class InvoicesService {
  constructor(
    @InjectRepository(Invoice)
    private invoicesRepository: Repository<Invoice>,
    private dataSource: DataSource,
    private clientsService: ClientsService,
    private projectsService: ProjectsService,
  ) {}

  /**
   * Next number for this user and year, based on the highest existing number
   * (not a count — a count reuses numbers after a deletion).
   */
  private async generateInvoiceNumber(
    manager: EntityManager,
    userId: string,
  ): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `INV-${year}-`;
    const row = await manager
      .createQueryBuilder(Invoice, 'invoice')
      .select(
        `MAX(CAST(SUBSTRING(invoice.invoiceNumber FROM ${prefix.length + 1}) AS INTEGER))`,
        'max',
      )
      .where('invoice.userId = :userId', { userId })
      .andWhere('invoice.invoiceNumber LIKE :prefix', { prefix: `${prefix}%` })
      .getRawOne<{ max: number | null }>();
    const next = (row?.max ?? 0) + 1;
    return `${prefix}${String(next).padStart(3, '0')}`;
  }

  static calculateTotal(items: { quantity: number; unitPrice: number }[]) {
    return roundMoney(
      items.reduce(
        (sum, item) => sum + lineAmount(item.quantity, item.unitPrice),
        0,
      ),
    );
  }

  private buildItems(
    manager: EntityManager,
    invoiceId: string,
    items: CreateInvoiceItemDto[],
  ) {
    return items.map((item) =>
      manager.create(InvoiceItem, {
        ...item,
        total: lineAmount(item.quantity, item.unitPrice),
        invoiceId,
      }),
    );
  }

  /**
   * Client and (optional) project must belong to the user, and the project
   * to the client. Returns the project, if there is one.
   */
  private async assertOwnership(
    userId: string,
    clientId: string,
    projectId?: string | null,
  ): Promise<Project | null> {
    await this.clientsService.findOne(userId, clientId);
    if (!projectId) return null;
    const project = await this.projectsService.findOne(userId, projectId);
    if (project.clientId !== clientId) {
      throw new BadRequestException(
        'projectId does not belong to the selected client',
      );
    }
    return project;
  }

  /** Sent invoices past their due date become overdue. */
  async refreshOverdue(userId: string): Promise<void> {
    await this.invoicesRepository
      .createQueryBuilder()
      .update(Invoice)
      .set({ status: InvoiceStatus.OVERDUE })
      .where('userId = :userId', { userId })
      .andWhere('status = :sent', { sent: InvoiceStatus.SENT })
      .andWhere('dueDate < CURRENT_DATE')
      .execute();
  }

  /**
   * The invoice's currency is fixed here (roadmap 5.4): the one asked for,
   * else its project's, else the account's setting at this moment. It is
   * stored on the invoice, so changing the setting later changes nothing.
   */
  async create(
    userId: string,
    dto: CreateInvoiceDto,
    defaultCurrency: string = DEFAULT_CURRENCY,
  ): Promise<Invoice> {
    const project = await this.assertOwnership(
      userId,
      dto.clientId,
      dto.projectId,
    );
    const currency = dto.currency ?? project?.currency ?? defaultCurrency;

    const id = await this.dataSource.transaction(async (manager) => {
      const invoice = manager.create(Invoice, {
        invoiceNumber: await this.generateInvoiceNumber(manager, userId),
        totalAmount: InvoicesService.calculateTotal(dto.items),
        userId,
        clientId: dto.clientId,
        projectId: dto.projectId,
        dueDate: dto.dueDate,
        status: dto.status,
        notes: dto.notes,
        currency,
      });
      const saved = await manager.save(invoice);
      await manager.save(this.buildItems(manager, saved.id, dto.items));
      return saved.id;
    });

    return this.findOne(userId, id);
  }

  /**
   * One page of invoices, optionally for a single client or project
   * (roadmap 4.5 and 4.6), plus the count per status for the tabs (4.8).
   *
   * The client and the project are checked before anything is read: each
   * service answers 404 for another user's record, so their id can never
   * select rows here.
   *
   * As on the projects list, the tab counts ignore `status` — a tab has to
   * show what it would contain, not what the current tab contains — but they
   * do respect `clientId` and `projectId`, because that is which invoices
   * the page is about. `refreshOverdue` runs before both, so a sent invoice
   * past its due date is counted under Overdue and not under Sent.
   */
  async findAll(
    userId: string,
    query: InvoiceListQueryDto,
  ): Promise<InvoiceListResult> {
    const { page = 1, limit = 20, status, clientId, projectId } = query;
    // Both are checked before anything is read: each answers 404 for another
    // user's record, so their id can never select rows here.
    if (clientId) await this.clientsService.findOne(userId, clientId);
    if (projectId) await this.projectsService.findOne(userId, projectId);
    await this.refreshOverdue(userId);

    const scope = {
      userId,
      ...(clientId ? { clientId } : {}),
      ...(projectId ? { projectId } : {}),
    };
    const [[data, total], statusRows] = await Promise.all([
      this.invoicesRepository.findAndCount({
        where: { ...scope, ...(status ? { status } : {}) },
        relations: ['client', 'project', 'items'],
        order: { createdAt: 'DESC' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.statusCounts(userId, clientId, projectId),
    ]);

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      statusCounts: buildStatusCounts(statusRows),
    };
  }

  /** How many invoices this user has in each status, for the tabs. */
  private statusCounts(
    userId: string,
    clientId?: string,
    projectId?: string,
  ): Promise<InvoiceStatusCountRow[]> {
    const qb = this.invoicesRepository
      .createQueryBuilder('invoice')
      .select('invoice.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('invoice.userId = :userId', { userId });
    if (clientId) qb.andWhere('invoice.clientId = :clientId', { clientId });
    if (projectId) qb.andWhere('invoice.projectId = :projectId', { projectId });
    return qb.groupBy('invoice.status').getRawMany<InvoiceStatusCountRow>();
  }

  async findOne(userId: string, id: string): Promise<Invoice> {
    const invoice = await this.invoicesRepository.findOne({
      where: { id, userId },
      relations: ['client', 'project', 'items'],
    });
    if (!invoice) throw new NotFoundException(`Invoice ${id} not found`);
    return invoice;
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateInvoiceDto,
  ): Promise<Invoice> {
    const invoice = await this.findOne(userId, id);
    // Paid is locked; the one move out is back to unpaid (roadmap 5.5).
    const status = checkPatch(invoice.status, dto);
    const { items, ...scalar } = dto;
    if (status !== undefined) scalar.status = status;

    // A sent invoice is a bill someone has: its currency is part of it.
    if (
      scalar.currency !== undefined &&
      scalar.currency !== invoice.currency &&
      invoice.status !== InvoiceStatus.DRAFT
    ) {
      throw new BadRequestException(
        "An invoice's currency can only change while it is a draft",
      );
    }

    const clientId = scalar.clientId ?? invoice.clientId;
    const projectId =
      scalar.projectId !== undefined ? scalar.projectId : invoice.projectId;
    if (scalar.clientId !== undefined || scalar.projectId !== undefined) {
      await this.assertOwnership(userId, clientId, projectId);
    }

    await this.dataSource.transaction(async (manager) => {
      if (items) {
        await manager.delete(InvoiceItem, { invoiceId: id });
        await manager.save(this.buildItems(manager, id, items));
      }
      await manager.update(
        Invoice,
        { id, userId },
        {
          ...scalar,
          ...(items
            ? { totalAmount: InvoicesService.calculateTotal(items) }
            : {}),
        },
      );
    });

    // Marked as unpaid after its due date: overdue, by the same rule (and
    // the same clock, the database's) as every other sent invoice.
    if (
      invoice.status === InvoiceStatus.PAID &&
      status === InvoiceStatus.SENT
    ) {
      await this.refreshOverdue(userId);
    }

    return this.findOne(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const invoice = await this.findOne(userId, id);
    assertDeletable(invoice.status);
    await this.invoicesRepository.remove(invoice);
  }
}
