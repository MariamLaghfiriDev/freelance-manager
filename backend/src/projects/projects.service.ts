import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from './project.entity';
import { Task, TaskStatus } from '../tasks/task.entity';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ClientsService } from '../clients/clients.service';
import { assertDateRange } from '../common/utils/dates';
import { PaginatedResult } from '../common/dto/pagination.dto';
import { ProjectListQueryDto } from '../common/dto/list-query.dto';
import {
  buildProjectRows,
  buildStatusCounts,
  taskCountMap,
  type ProjectListRow,
  type StatusCountRow,
  type StatusCounts,
  type TaskCountRow,
} from './project-rows';

/** The list answers with the tab counts alongside the page of rows. */
export interface ProjectListResult extends PaginatedResult<ProjectListRow> {
  statusCounts: StatusCounts;
}

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project)
    private projectsRepository: Repository<Project>,
    @InjectRepository(Task)
    private tasksRepository: Repository<Task>,
    private clientsService: ClientsService,
  ) {}

  async create(userId: string, dto: CreateProjectDto): Promise<Project> {
    // The client must belong to the current user (throws 404 otherwise).
    await this.clientsService.findOne(userId, dto.clientId);
    assertDateRange(dto.startDate, dto.endDate);
    const project = this.projectsRepository.create({ ...dto, userId });
    const saved = await this.projectsRepository.save(project);
    return this.findOne(userId, saved.id);
  }

  /**
   * One page of projects, each with its task progress, plus the count per
   * status for the tabs (roadmap 4.5).
   *
   * `clientId` narrows the list to one client, and the client is checked
   * first: `clientsService.findOne` answers 404 for somebody else's client,
   * so another user's id can never reach a query here, let alone return a
   * row. The tab counts ignore `status` — a tab has to show what it would
   * contain, not what the current tab contains — but they do respect
   * `clientId`, because that is which projects the page is about.
   */
  async findAll(
    userId: string,
    query: ProjectListQueryDto,
  ): Promise<ProjectListResult> {
    const { page = 1, limit = 20, status, clientId } = query;
    if (clientId) await this.clientsService.findOne(userId, clientId);

    const scope = { userId, ...(clientId ? { clientId } : {}) };
    const [projects, total] = await this.projectsRepository.findAndCount({
      where: { ...scope, ...(status ? { status } : {}) },
      relations: ['client'],
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const [taskRows, statusRows] = await Promise.all([
      this.taskCounts(
        userId,
        projects.map((p) => p.id),
      ),
      this.statusCounts(userId, clientId),
    ]);

    return {
      data: buildProjectRows(projects, taskCountMap(taskRows)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      statusCounts: buildStatusCounts(statusRows),
    };
  }

  /** Done and total tasks for the projects on this page, this user only. */
  private taskCounts(
    userId: string,
    projectIds: string[],
  ): Promise<TaskCountRow[]> {
    if (projectIds.length === 0) return Promise.resolve([]);
    return this.tasksRepository
      .createQueryBuilder('task')
      .select('task.projectId', 'projectId')
      .addSelect('COUNT(*)', 'total')
      .addSelect('SUM(CASE WHEN task.status = :done THEN 1 ELSE 0 END)', 'done')
      .innerJoin(Project, 'project', 'project.id = task.projectId')
      .where('project.userId = :userId', { userId })
      .andWhere('task.projectId IN (:...projectIds)', { projectIds })
      .setParameter('done', TaskStatus.DONE)
      .groupBy('task.projectId')
      .getRawMany<TaskCountRow>();
  }

  /** How many projects this user has in each status, for the tabs. */
  private statusCounts(
    userId: string,
    clientId?: string,
  ): Promise<StatusCountRow[]> {
    const qb = this.projectsRepository
      .createQueryBuilder('project')
      .select('project.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('project.userId = :userId', { userId });
    if (clientId) qb.andWhere('project.clientId = :clientId', { clientId });
    return qb.groupBy('project.status').getRawMany<StatusCountRow>();
  }

  async findOne(userId: string, id: string): Promise<Project> {
    const project = await this.projectsRepository.findOne({
      where: { id, userId },
      relations: ['client'],
    });
    if (!project) throw new NotFoundException(`Project ${id} not found`);
    return project;
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateProjectDto,
  ): Promise<Project> {
    const project = await this.findOne(userId, id);
    if (dto.clientId && dto.clientId !== project.clientId) {
      await this.clientsService.findOne(userId, dto.clientId);
      // Drop the loaded relation so TypeORM saves the new clientId.
      delete (project as Partial<Project>).client;
    }
    assertDateRange(
      dto.startDate ?? project.startDate,
      dto.endDate ?? project.endDate,
    );
    Object.assign(project, dto);
    await this.projectsRepository.save(project);
    return this.findOne(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const project = await this.findOne(userId, id);
    await this.projectsRepository.remove(project);
  }
}
