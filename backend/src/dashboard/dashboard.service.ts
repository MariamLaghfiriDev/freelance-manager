import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from '../clients/client.entity';
import { Project, ProjectStatus } from '../projects/project.entity';
import { Invoice, InvoiceStatus } from '../invoices/invoice.entity';
import { Task, TaskStatus } from '../tasks/task.entity';
import { InvoicesService } from '../invoices/invoices.service';
import { toTotals, type CurrencySumRow } from '../common/currency/money-totals';
import {
  buildAttention,
  ENDING_SOON_DAYS,
  type EndingProjectRow,
  type OverdueInvoiceRow,
} from './attention';

/** Up to this many projects in the "Active projects" list. */
const ACTIVE_PROJECTS_LIMIT = 4;

const ACTIVE_STATUSES = [ProjectStatus.PENDING, ProjectStatus.IN_PROGRESS];

interface TaskCountRow {
  projectId: string;
  total: string;
  done: string;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Client)
    private clientsRepository: Repository<Client>,
    @InjectRepository(Project)
    private projectsRepository: Repository<Project>,
    @InjectRepository(Invoice)
    private invoicesRepository: Repository<Invoice>,
    @InjectRepository(Task)
    private tasksRepository: Repository<Task>,
    private invoicesService: InvoicesService,
  ) {}

  /** Invoice totals in these statuses, one row per currency. */
  private sumByCurrency(
    userId: string,
    statuses: InvoiceStatus[],
  ): Promise<CurrencySumRow[]> {
    return this.invoicesRepository
      .createQueryBuilder('invoice')
      .select('invoice.currency', 'currency')
      .addSelect('SUM(invoice.totalAmount)', 'total')
      .where('invoice.userId = :userId', { userId })
      .andWhere('invoice.status IN (:...statuses)', { statuses })
      .groupBy('invoice.currency')
      .getRawMany<CurrencySumRow>();
  }

  /** Done and total tasks per project, for this user only. */
  private async taskCounts(
    userId: string,
  ): Promise<Map<string, { done: number; total: number }>> {
    const rows = await this.tasksRepository
      .createQueryBuilder('task')
      .select('task.projectId', 'projectId')
      .addSelect('COUNT(*)', 'total')
      .addSelect('SUM(CASE WHEN task.status = :done THEN 1 ELSE 0 END)', 'done')
      .innerJoin(Project, 'project', 'project.id = task.projectId')
      .where('project.userId = :userId', { userId })
      .setParameter('done', TaskStatus.DONE)
      .groupBy('task.projectId')
      .getRawMany<TaskCountRow>();

    return new Map(
      rows.map((r) => [
        r.projectId,
        { done: parseInt(r.done, 10) || 0, total: parseInt(r.total, 10) || 0 },
      ]),
    );
  }

  async getDashboard(userId: string) {
    await this.invoicesService.refreshOverdue(userId);

    const [
      totalClients,
      projectCounts,
      invoiceCounts,
      revenueResult,
      unpaidResult,
      recentProjects,
      recentInvoices,
    ] = await Promise.all([
      // Total clients
      this.clientsRepository.count({ where: { userId } }),

      // Projects grouped by status
      this.projectsRepository
        .createQueryBuilder('project')
        .select('project.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('project.userId = :userId', { userId })
        .groupBy('project.status')
        .getRawMany<{ status: ProjectStatus; count: string }>(),

      // Invoices grouped by status
      this.invoicesRepository
        .createQueryBuilder('invoice')
        .select('invoice.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('invoice.userId = :userId', { userId })
        .groupBy('invoice.status')
        .getRawMany<{ status: InvoiceStatus; count: string }>(),

      // Revenue (paid invoices) and unpaid (sent + overdue), one sum per
      // currency: amounts in different currencies are never added (5.4).
      this.sumByCurrency(userId, [InvoiceStatus.PAID]),
      this.sumByCurrency(userId, [InvoiceStatus.SENT, InvoiceStatus.OVERDUE]),

      // Recent projects (last 5)
      this.projectsRepository.find({
        where: { userId },
        relations: ['client'],
        order: { createdAt: 'DESC' },
        take: 5,
      }),

      // Recent invoices (last 5)
      this.invoicesRepository.find({
        where: { userId },
        relations: ['client'],
        order: { createdAt: 'DESC' },
        take: 5,
      }),
    ]);

    // --- Needs attention, and the active projects with their progress.
    const today = new Date();
    const horizon = new Date(today);
    horizon.setUTCDate(horizon.getUTCDate() + ENDING_SOON_DAYS);
    const horizonDate = horizon.toISOString().slice(0, 10);

    const [
      counts,
      openTaskRow,
      overdueInvoices,
      endingProjects,
      activeProjectRows,
    ] = await Promise.all([
      this.taskCounts(userId),

      // Open tasks on the projects still running: a completed project's
      // leftovers are not work in hand.
      this.tasksRepository
        .createQueryBuilder('task')
        .select('COUNT(*)', 'open')
        .innerJoin(Project, 'project', 'project.id = task.projectId')
        .where('project.userId = :userId', { userId })
        .andWhere('project.status IN (:...statuses)', {
          statuses: ACTIVE_STATUSES,
        })
        .andWhere('task.status != :done', { done: TaskStatus.DONE })
        .getRawOne<{ open: string }>(),

      // Already overdue: refreshOverdue() above has just re-flagged them.
      this.invoicesRepository.find({
        where: { userId, status: InvoiceStatus.OVERDUE },
        relations: ['client'],
        order: { dueDate: 'ASC' },
      }),

      // Running projects whose end date is within a week, or already past.
      this.projectsRepository
        .createQueryBuilder('project')
        .leftJoinAndSelect('project.client', 'client')
        .where('project.userId = :userId', { userId })
        .andWhere('project.status = :status', {
          status: ProjectStatus.IN_PROGRESS,
        })
        .andWhere('project.endDate IS NOT NULL')
        .andWhere('project.endDate <= :horizon', { horizon: horizonDate })
        .orderBy('project.endDate', 'ASC')
        .getMany(),

      // Soonest deadline first; projects with no end date come last.
      this.projectsRepository
        .createQueryBuilder('project')
        .leftJoinAndSelect('project.client', 'client')
        .where('project.userId = :userId', { userId })
        .andWhere('project.status IN (:...statuses)', {
          statuses: ACTIVE_STATUSES,
        })
        .orderBy('project.endDate', 'ASC', 'NULLS LAST')
        .addOrderBy('project.createdAt', 'DESC')
        .take(ACTIVE_PROJECTS_LIMIT)
        .getMany(),
    ]);

    const openTasks = (projectId: string) => {
      const c = counts.get(projectId);
      return c ? c.total - c.done : 0;
    };

    const attention = buildAttention(
      overdueInvoices.map<OverdueInvoiceRow>((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        client: i.client?.fullName ?? null,
        amount: i.totalAmount,
        currency: i.currency,
        dueDate: String(i.dueDate),
      })),
      endingProjects.map<EndingProjectRow>((p) => ({
        id: p.id,
        title: p.title,
        client: p.client?.fullName ?? null,
        endDate: String(p.endDate),
        openTasks: openTasks(p.id),
      })),
      today,
    );

    const activeProjects = activeProjectRows.map((p) => {
      const c = counts.get(p.id) ?? { done: 0, total: 0 };
      return {
        id: p.id,
        title: p.title,
        client: p.client?.fullName ?? null,
        doneTasks: c.done,
        totalTasks: c.total,
      };
    });

    const totalOpenTasks = parseInt(openTaskRow?.open ?? '0', 10) || 0;

    // Build project status map
    const projectsByStatus = Object.values(ProjectStatus).reduce(
      (acc, s) => ({ ...acc, [s]: 0 }),
      {} as Record<ProjectStatus, number>,
    );
    for (const row of projectCounts) {
      projectsByStatus[row.status] = parseInt(row.count, 10);
    }

    // Build invoice status map
    const invoicesByStatus = Object.values(InvoiceStatus).reduce(
      (acc, s) => ({ ...acc, [s]: 0 }),
      {} as Record<InvoiceStatus, number>,
    );
    for (const row of invoiceCounts) {
      invoicesByStatus[row.status] = parseInt(row.count, 10);
    }

    return {
      totalClients,
      projects: projectsByStatus,
      invoices: invoicesByStatus,
      // One entry per currency, alphabetical; empty when there is none.
      revenue: toTotals(revenueResult),
      unpaid: toTotals(unpaidResult),
      recentProjects,
      recentInvoices,
      attention,
      activeProjects,
      totalOpenTasks,
    };
  }
}
