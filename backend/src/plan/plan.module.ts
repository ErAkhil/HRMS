import { Global, Module } from '@nestjs/common';
import { PlanService } from './plan.service';
import { PlanGuard } from './plan.guard';
import { SeatLimitService } from './seat-limit.service';
import { PlanController } from './plan.controller';

@Global()
@Module({
  providers: [PlanService, PlanGuard, SeatLimitService],
  controllers: [PlanController],
  exports: [PlanService, PlanGuard, SeatLimitService],
})
export class PlanModule {}
