import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { TimesheetsController } from './timesheets.controller';
import { TimesheetsService } from './timesheets.service';
import { TimesheetApprovalsService } from './timesheet-approvals.service';
import { TimesheetWeekService } from './timesheet-week.service';

@Module({
  imports: [AuditModule],
  providers: [TimesheetsService, TimesheetApprovalsService, TimesheetWeekService],
  controllers: [TimesheetsController],
})
export class TimesheetsModule {}
