import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { JobRunner } from '../jobs/job-runner.service';
import { PrismaService } from '../prisma/prisma.service';
import { applyDueSalaries } from './salary-revisions';

@Injectable()
export class SalaryScheduler {
  private readonly logger = new Logger(SalaryScheduler.name);

  constructor(private readonly prisma: PrismaService, private readonly jobs: JobRunner) {}

  // Hourly rather than nightly: each company's day starts at its own local midnight.
  @Cron('5 * * * *')
  async applyDue() {
    await this.jobs.run('salary-revisions-due', 50, async () => {
      const changed = await applyDueSalaries(this.prisma);
      if (changed) this.logger.log(`Salary changes now in force: ${changed}`);
    });
  }
}
