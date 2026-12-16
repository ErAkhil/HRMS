import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { LeaveService } from './leave.service';
import { LeaveController } from './leave.controller';
import { LeaveSettingsController } from './leave-settings.controller';
import { LeaveSettingsService } from './leave-settings.service';
import { LeaveBalanceService } from './leave-balance.service';
import { LeaveRulesService } from './leave-rules.service';
import { LeaveAttendanceService } from './leave-attendance.service';
import { LeaveNotifier } from './leave-notifier.service';
import { HolidaysService } from './holidays.service';

@Module({
  imports: [AuditModule],
  providers: [LeaveService, LeaveSettingsService, LeaveBalanceService, LeaveRulesService, LeaveAttendanceService, LeaveNotifier, HolidaysService],
  controllers: [LeaveSettingsController, LeaveController],
  exports: [LeaveService, LeaveBalanceService, LeaveSettingsService],
})
export class LeaveModule {}
