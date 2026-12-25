import { Module } from '@nestjs/common';
import { OnboardingService } from './onboarding.service';
import { OffboardingService } from './offboarding.service';
import { ExitChecklistService } from './exit-checklist.service';
import { OnboardingController } from './onboarding.controller';
import { OnboardingScheduler } from './onboarding.scheduler';
import { LifecycleRemindersService } from './lifecycle-reminders.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  providers: [OnboardingService, OffboardingService, ExitChecklistService, OnboardingScheduler, LifecycleRemindersService],
  controllers: [OnboardingController],
})
export class OnboardingModule {}
