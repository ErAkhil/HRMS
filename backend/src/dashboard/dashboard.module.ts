import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { HrDashboardService } from './hr-dashboard.service';
import { MyDashboardService } from './my-dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  providers: [DashboardService, HrDashboardService, MyDashboardService],
  controllers: [DashboardController],
})
export class DashboardModule {}
