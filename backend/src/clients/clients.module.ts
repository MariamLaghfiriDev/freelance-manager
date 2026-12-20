import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from './client.entity';
import { Project } from '../projects/project.entity';
import { Invoice } from '../invoices/invoice.entity';
import { ClientsService } from './clients.service';
import { ClientsController } from './clients.controller';

@Module({
  // Projects and invoices are read only to count them and total what is owed
  // on the list (roadmap 4.4); both repositories stay read-only here.
  imports: [TypeOrmModule.forFeature([Client, Project, Invoice])],
  providers: [ClientsService],
  controllers: [ClientsController],
  exports: [ClientsService],
})
export class ClientsModule {}
