import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project, ProjectStatus } from './project.entity';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ClientsService } from '../clients/clients.service';
import { assertDateRange } from '../common/utils/dates';
import { PaginationDto, PaginatedResult } from '../common/dto/pagination.dto';

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project)
    private projectsRepository: Repository<Project>,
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

  async findAll(
    userId: string,
    status: ProjectStatus | undefined,
    pagination: PaginationDto,
  ): Promise<PaginatedResult<Project>> {
    const { page = 1, limit = 20 } = pagination;
    const [data, total] = await this.projectsRepository.findAndCount({
      where: { userId, ...(status ? { status } : {}) },
      relations: ['client'],
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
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
