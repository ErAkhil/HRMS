import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { OnboardingService } from './onboarding.service';

@Injectable()
export class OnboardingScheduler {
  private readonly logger = new Logger(OnboardingScheduler.name);

  constructor(private readonly onboarding: OnboardingService) {}

  @Cron('15 0 * * *')
  async deactivateExpiredExits() {
    const count = await this.onboarding.deactivateExpiredExits();
    if (count) this.logger.log(`Deactivated ${count} employee(s) past their last working day`);
  }
}
