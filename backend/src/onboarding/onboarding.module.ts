import { Module } from '@nestjs/common';
import { OnboardingService } from './onboarding.service';
import { OnboardingController } from './onboarding.controller';
import { OnboardingScheduler } from './onboarding.scheduler';

@Module({
  providers: [OnboardingService, OnboardingScheduler],
  controllers: [OnboardingController],
})
export class OnboardingModule {}
