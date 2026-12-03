import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Expense } from './expense.entity';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { ProjectsService } from '../projects/projects.service';

@Injectable()
export class ExpensesService {
  constructor(
    @InjectRepository(Expense)
    private expensesRepository: Repository<Expense>,
    private projectsService: ProjectsService,
  ) {}

  async create(
    userId: string,
    projectId: string,
    dto: CreateExpenseDto,
  ): Promise<Expense> {
    await this.projectsService.findOne(userId, projectId);
    const expense = this.expensesRepository.create({ ...dto, projectId });
    return this.expensesRepository.save(expense);
  }

  async findAll(userId: string, projectId: string): Promise<Expense[]> {
    await this.projectsService.findOne(userId, projectId);
    return this.expensesRepository.find({
      where: { projectId },
      order: { date: 'DESC' },
    });
  }

  async findOne(
    userId: string,
    projectId: string,
    id: string,
  ): Promise<Expense> {
    await this.projectsService.findOne(userId, projectId);
    const expense = await this.expensesRepository.findOne({
      where: { id, projectId },
    });
    if (!expense) throw new NotFoundException(`Expense ${id} not found`);
    return expense;
  }

  async update(
    userId: string,
    projectId: string,
    id: string,
    dto: UpdateExpenseDto,
  ): Promise<Expense> {
    const expense = await this.findOne(userId, projectId, id);
    Object.assign(expense, dto);
    return this.expensesRepository.save(expense);
  }

  async remove(userId: string, projectId: string, id: string): Promise<void> {
    const expense = await this.findOne(userId, projectId, id);
    await this.expensesRepository.remove(expense);
  }
}
