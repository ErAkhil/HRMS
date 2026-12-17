import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { AuditModule } from '../audit/audit.module';
import { LeaveModule } from '../leave/leave.module';
import { GeolocationService } from '../common/services/geolocation.service';
import { AttendanceService } from './attendance.service';
import { AttendanceController } from './attendance.controller';
import { AttendanceScheduler } from './attendance.scheduler';
import { AttendanceContextService } from './attendance-context.service';
import { AttendanceClockService } from './attendance-clock.service';
import { AttendanceDayService } from './attendance-day.service';
import { AttendanceNotifier } from './attendance-notifier.service';
import { AttendanceCorrectionsService } from './attendance-corrections.service';
import { AttendanceReviewService } from './attendance-review.service';
import { AttendanceCorrectionsController } from './attendance-corrections.controller';
import { AttendanceSetupController } from './attendance-setup.controller';
import { WorkScheduleService } from './work-schedule.service';
import { CompOffService } from './comp-off.service';
import { PayrollExportService } from './payroll-export.service';
import { IdleService } from './idle/idle.service';
import { IdleAdminService } from './idle/idle-admin.service';
import { IdleAlertsService } from './idle/idle-alerts.service';
import { IdleController } from './idle/idle.controller';
import { ShiftSchedulingController } from './shift-scheduling.controller';
import { ShiftSchedulingService } from './shift-scheduling.service';
import { OfficeLocationController } from './office-location.controller';
import { OfficeLocationService } from './office-location.service';

@Module({
  imports: [EventsModule, AuditModule, LeaveModule],
  providers: [
    AttendanceService, AttendanceScheduler, AttendanceContextService, AttendanceClockService, AttendanceDayService,
    AttendanceNotifier, AttendanceCorrectionsService, AttendanceReviewService, WorkScheduleService, CompOffService,
    ShiftSchedulingService, GeolocationService, OfficeLocationService, PayrollExportService,
    IdleService, IdleAdminService, IdleAlertsService,
  ],
  controllers: [IdleController, AttendanceSetupController, AttendanceCorrectionsController, AttendanceController, ShiftSchedulingController, OfficeLocationController],
  exports: [AttendanceService],
})
export class AttendanceModule {}
