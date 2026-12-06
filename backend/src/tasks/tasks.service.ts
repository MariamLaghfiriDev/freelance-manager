import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Task, TaskStatus } from './task.entity';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { ProjectsService } from '../projects/projects.service';

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task)
    private tasksRepository: Repository<Task>,
    private projectsService: ProjectsService,
  ) {}

  async create(
    userId: string,
    projectId: string,
    dto: CreateTaskDto,
  ): Promise<Task> {
    // Verify project belongs to user
    await this.projectsService.findOne(userId, projectId);
    const task = this.tasksRepository.create({ ...dto, projectId });
    return this.tasksRepository.save(task);
  }

  async findAll(
    userId: string,
    projectId: string,
    status?: TaskStatus,
  ): Promise<Task[]> {
    await this.projectsService.findOne(userId, projectId);
    return this.tasksRepository.find({
      where: { projectId, ...(status ? { status } : {}) },
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(userId: string, projectId: string, id: string): Promise<Task> {
    // Verify ownership via project, and that the task is in *this* project.
    await this.projectsService.findOne(userId, projectId);
    const task = await this.tasksRepository.findOne({
      where: { id, projectId },
    });
    if (!task) throw new NotFoundException(`Task ${id} not found`);
    return task;
  }

  async update(
    userId: string,
    projectId: string,
    id: string,
    dto: UpdateTaskDto,
  ): Promise<Task> {
    const task = await this.findOne(userId, projectId, id);
    Object.assign(task, dto);
    return this.tasksRepository.save(task);
  }

  async remove(userId: string, projectId: string, id: string): Promise<void> {
    const task = await this.findOne(userId, projectId, id);
    await this.tasksRepository.remove(task);
  }
}
