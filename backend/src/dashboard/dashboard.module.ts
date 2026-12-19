import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from '../clients/client.entity';
import { Project } from '../projects/project.entity';
import { Invoice } from '../invoices/invoice.entity';
import { Task } from '../tasks/task.entity';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { InvoicesModule } from '../invoices/invoices.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Client, Project, Invoice, Task]),
    InvoicesModule,
  ],
  providers: [DashboardService],
  controllers: [DashboardController],
})
export class DashboardModule {}
