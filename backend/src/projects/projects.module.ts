import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from './project.entity';
import { Task } from '../tasks/task.entity';
import { ProjectsService } from './projects.service';
import { ProjectsController } from './projects.controller';
import { ClientsModule } from '../clients/clients.module';

@Module({
  // Tasks are read only to count each project's progress (roadmap 4.5).
  imports: [TypeOrmModule.forFeature([Project, Task]), ClientsModule],
  providers: [ProjectsService],
  controllers: [ProjectsController],
  exports: [ProjectsService],
})
export class ProjectsModule {}
