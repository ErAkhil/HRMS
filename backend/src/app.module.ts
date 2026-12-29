import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { EmployeesModule } from './employees/employees.module';
import { AttendanceModule } from './attendance/attendance.module';
import { LeaveModule } from './leave/leave.module';
import { TasksModule } from './tasks/tasks.module';
import { MeetingsModule } from './meetings/meetings.module';
import { PayrollModule } from './payroll/payroll.module';
import { PerformanceModule } from './performance/performance.module';
import { RecruitmentModule } from './recruitment/recruitment.module';
import { LearningModule } from './learning/learning.module';
import { EventsModule } from './events/events.module';
import { AuditModule } from './audit/audit.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SearchModule } from './search/search.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { ReportsModule } from './reports/reports.module';
import { CelebrationsModule } from './celebrations/celebrations.module';
import { AdminModule } from './admin/admin.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { InvitationsModule } from './invitations/invitations.module';
import { DepartmentsModule } from './departments/departments.module';
import { CollaborationModule } from './collaboration/collaboration.module';
import { DmModule } from './dm/dm.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { ReimbursementsModule } from './reimbursements/reimbursements.module';
import { AiContextModule } from './ai-context/ai-context.module';
import { HealthModule } from './health/health.module';
import { AiConversationsModule } from './ai-conversations/ai-conversations.module';
import { MailModule } from './mail/mail.module';
import { PlanModule } from './plan/plan.module';
import { PlanTrialsModule } from './plan/plan-trials.module';
import { SessionModule } from './auth/session.module';
import { trackCaller } from './common/utils/caller-tracker';
import { extractIp } from './common/utils/extract-ip';
import { JobsModule } from './jobs/jobs.module';
import { RedisModule } from './redis/redis.module';
import { RedisService } from './redis/redis.service';
import { RequestCounter } from './throttle/request-counter';
import { ActivityModule } from './activity/activity.module';
import { SetupModule } from './setup/setup.module';
import { CareersModule } from './careers/careers.module';
import { AssetsModule } from './assets/assets.module';
import { HelpdeskModule } from './helpdesk/helpdesk.module';
import { DocumentsModule } from './documents/documents.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { RecognitionModule } from './recognition/recognition.module';
import { TimesheetsModule } from './timesheets/timesheets.module';
import { TaxModule } from './tax/tax.module';
import { BillingModule } from './billing/billing.module';

@Module({
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    RedisModule,
    JobsModule,
    MailModule,
    PlanModule,
    PlanTrialsModule,
    ActivityModule,
    SessionModule,
    ThrottlerModule.forRootAsync({
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        storage: new RequestCounter(redis),
        throttlers: [
          {
            name: 'default',
            ttl: 60_000,  // 1 minute window
            limit: 120,   // per signed-in session, or per account when signed out
            getTracker: trackCaller,
          },
          {
            name: 'ip',
            ttl: 60_000,
            limit: 3000,  // per address and route; a whole office can share one address
            getTracker: extractIp,
          },
        ],
      }),
    }),
    PrismaModule,
    EventsModule,
    AuditModule,
    AuthModule,
    EmployeesModule,
    AttendanceModule,
    LeaveModule,
    TasksModule,
    MeetingsModule,
    PayrollModule,
    PerformanceModule,
    RecruitmentModule,
    LearningModule,
    NotificationsModule,
    SearchModule,
    DashboardModule,
    ReportsModule,
    CelebrationsModule,
    AdminModule,
    OrganizationsModule,
    InvitationsModule,
    DepartmentsModule,
    CollaborationModule,
    DmModule,
    OnboardingModule,
    ReimbursementsModule,
    AiContextModule,
    HealthModule,
    SetupModule,
    CareersModule,
    AssetsModule,
    HelpdeskModule,
    DocumentsModule,
    AnnouncementsModule,
    RecognitionModule,
    TimesheetsModule,
    TaxModule,
    BillingModule,
      AiConversationsModule,
  ],
})
export class AppModule {}
