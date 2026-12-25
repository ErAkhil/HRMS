import { Module } from '@nestjs/common';
import { LearningService } from './learning.service';
import { CoursesService } from './courses.service';
import { LearningController } from './learning.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  providers: [LearningService, CoursesService],
  controllers: [LearningController],
})
export class LearningModule {}
