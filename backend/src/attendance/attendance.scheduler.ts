import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AttendanceDayService } from './attendance-day.service';

@Injectable()
export class AttendanceScheduler {
  private readonly logger = new Logger(AttendanceScheduler.name);
  private running = false;

  constructor(private readonly days: AttendanceDayService) {}

  // Frequent rather than nightly: each org's day ends at its own local midnight, and a missed run catches up.
  @Cron('*/15 * * * *')
  async dayEnd() {
    if (this.running) return;
    this.running = true;
    try {
      const r = await this.days.runAll();
      if (r.autoClosed || r.days) {
        this.logger.log(`Day-end: orgs=${r.orgCount} autoClosed=${r.autoClosed} days=${r.days} absent=${r.absent} onLeave=${r.onLeave}`);
      }
    } finally {
      this.running = false;
    }
  }
}
