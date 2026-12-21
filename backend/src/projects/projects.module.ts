import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from './project.entity';
import { Task } from '../tasks/task.entity';
import { Expense } from '../expenses/expense.entity';
import { Invoice } from '../invoices/invoice.entity';
import { ProjectsService } from './projects.service';
import { ProjectsController } from './projects.controller';
import { ClientsModule } from '../clients/clients.module';

@Module({
  // Tasks, expenses and invoices are read only to count progress (4.5) and
  // total what a project has cost and earned (4.6). Repositories rather than
  // the other modules' services, so there is no cycle with InvoicesModule.
  imports: [
    TypeOrmModule.forFeature([Project, Task, Expense, Invoice]),
    ClientsModule,
  ],
  providers: [ProjectsService],
  controllers: [ProjectsController],
  exports: [ProjectsService],
})
export class ProjectsModule {}
