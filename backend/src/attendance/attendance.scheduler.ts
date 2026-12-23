import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { JobRunner } from '../jobs/job-runner.service';
import { AttendanceDayService } from './attendance-day.service';

@Injectable()
export class AttendanceScheduler {
  private readonly logger = new Logger(AttendanceScheduler.name);

  constructor(private readonly days: AttendanceDayService, private readonly jobs: JobRunner) {}

  // Frequent rather than nightly: each org's day ends at its own local midnight, and a missed run catches up.
  @Cron('*/15 * * * *')
  async dayEnd() {
    await this.jobs.run('attendance-day-end', 10, async () => {
      const r = await this.days.runAll();
      if (r.autoClosed || r.days || r.absent || r.onLeave) {
        this.logger.log(`Day-end: orgs=${r.orgCount} autoClosed=${r.autoClosed} days=${r.days} absent=${r.absent} onLeave=${r.onLeave}`);
      }
    });
  }
}
