import { Module } from '@nestjs/common';
import { TasksService } from './tasks.service';
import { ProjectsService } from './projects.service';
import { TasksController } from './tasks.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  providers: [TasksService, ProjectsService],
  controllers: [TasksController],
  exports: [TasksService],
})
export class TasksModule {}
