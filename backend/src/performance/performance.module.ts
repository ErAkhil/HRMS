import { Module } from '@nestjs/common';
import { PerformanceService } from './performance.service';
import { ReviewsService } from './reviews.service';
import { PerformanceController } from './performance.controller';

@Module({
  providers: [PerformanceService, ReviewsService],
  controllers: [PerformanceController],
})
export class PerformanceModule {}
