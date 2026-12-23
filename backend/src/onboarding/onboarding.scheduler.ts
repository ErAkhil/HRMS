import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { JobRunner } from '../jobs/job-runner.service';
import { OnboardingService } from './onboarding.service';

@Injectable()
export class OnboardingScheduler {
  private readonly logger = new Logger(OnboardingScheduler.name);

  constructor(private readonly onboarding: OnboardingService, private readonly jobs: JobRunner) {}

  @Cron('15 0 * * *')
  async deactivateExpiredExits() {
    await this.jobs.run('expired-exits', 12 * 60, async () => {
      const count = await this.onboarding.deactivateExpiredExits();
      if (count) this.logger.log(`Deactivated ${count} employee(s) past their last working day`);
    });
  }
}
