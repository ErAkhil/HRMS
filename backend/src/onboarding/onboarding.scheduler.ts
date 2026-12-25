import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { JobRunner } from '../jobs/job-runner.service';
import { OffboardingService } from './offboarding.service';

@Injectable()
export class OnboardingScheduler {
  private readonly logger = new Logger(OnboardingScheduler.name);

  constructor(private readonly offboarding: OffboardingService, private readonly jobs: JobRunner) {}

  // Hourly, because a last day ends at midnight in each company's own time zone.
  @Cron('15 * * * *')
  async deactivateExpiredExits() {
    await this.jobs.run('expired-exits', 50, async () => {
      const count = await this.offboarding.deactivateExpiredExits();
      if (count) this.logger.log(`Deactivated ${count} employee(s) past their last working day`);
    });
  }
}
