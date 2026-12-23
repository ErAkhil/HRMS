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
import { ApprovalChainsService } from './approval-chains.service';
import { DelegationService } from './delegation.service';
import { LeaveApprovalsService } from './leave-approvals.service';
import { ApprovalRoutingController } from './approval-routing.controller';

@Module({
  imports: [AuditModule],
  providers: [
    LeaveService, LeaveSettingsService, LeaveBalanceService, LeaveRulesService, LeaveAttendanceService, LeaveNotifier, HolidaysService,
    ApprovalChainsService, DelegationService, LeaveApprovalsService,
  ],
  controllers: [LeaveSettingsController, ApprovalRoutingController, LeaveController],
  exports: [LeaveService, LeaveBalanceService, LeaveSettingsService, DelegationService, LeaveApprovalsService],
})
export class LeaveModule {}
