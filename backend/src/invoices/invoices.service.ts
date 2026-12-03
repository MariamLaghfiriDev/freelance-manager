import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Invoice, InvoiceStatus } from './invoice.entity';
import { InvoiceItem } from './invoice-item.entity';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { UpdateInvoiceDto } from './dto/update-invoice.dto';
import {
  PaginationDto,
  PaginatedResult,
} from '../common/dto/pagination.dto';

@Injectable()
export class InvoicesService {
  constructor(
    @InjectRepository(Invoice)
    private invoicesRepository: Repository<Invoice>,
    @InjectRepository(InvoiceItem)
    private invoiceItemsRepository: Repository<InvoiceItem>,
    private dataSource: DataSource,
  ) {}

  private calculateTotal(
    items: { quantity: number; unitPrice: number }[],
  ): number {
    return items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  }

  async create(userId: string, dto: CreateInvoiceDto): Promise<Invoice> {
    const totalAmount = this.calculateTotal(dto.items);

    const savedInvoice = await this.dataSource.transaction(async (manager) => {
      const year = new Date().getFullYear();
      const prefix = `INV-${year}-`;

      const result = await manager
        .createQueryBuilder(Invoice, 'invoice')
        .setLock('pessimistic_write')
        .select('MAX(invoice.invoiceNumber)', 'max')
        .where('invoice.userId = :userId', { userId })
        .andWhere('invoice.invoiceNumber LIKE :prefix', {
          prefix: `${prefix}%`,
        })
        .getRawOne<{ max: string | null }>();

      const last = result?.max
        ? parseInt(result.max.replace(prefix, ''), 10)
        : 0;
      const invoiceNumber = `${prefix}${String(last + 1).padStart(3, '0')}`;

      const invoice = manager.create(Invoice, {
        invoiceNumber,
        totalAmount,
        userId,
        clientId: dto.clientId,
        projectId: dto.projectId,
        dueDate: dto.dueDate,
        status: dto.status,
        notes: dto.notes,
      });
      const saved = await manager.save(invoice);

      const items = dto.items.map((item) =>
        manager.create(InvoiceItem, {
          ...item,
          total: item.quantity * item.unitPrice,
          invoiceId: saved.id,
        }),
      );
      await manager.save(items);

      return saved;
    });

    return this.findOne(userId, savedInvoice.id);
  }

  async findAll(
    userId: string,
    status: InvoiceStatus | undefined,
    pagination: PaginationDto,
  ): Promise<PaginatedResult<Invoice>> {
    const { page = 1, limit = 20 } = pagination;
    const where: Record<string, unknown> = { userId };
    if (status) where.status = status;
    const [data, total] = await this.invoicesRepository.findAndCount({
      where,
      relations: ['client', 'project', 'items'],
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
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
    await this.findOne(userId, id);

    const { items, ...scalar } = dto;

    if (items !== undefined) {
      await this.invoiceItemsRepository.delete({ invoiceId: id });
      await this.invoiceItemsRepository.save(
        items.map((item) =>
          this.invoiceItemsRepository.create({
            ...item,
            total: item.quantity * item.unitPrice,
            invoiceId: id,
          }),
        ),
      );
      (scalar as Record<string, unknown>).totalAmount =
        this.calculateTotal(items);
    }

    if (Object.keys(scalar).length > 0) {
      await this.invoicesRepository.update({ id, userId }, scalar);
    }

    return this.findOne(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const invoice = await this.findOne(userId, id);
    await this.invoicesRepository.remove(invoice);
  }
}
