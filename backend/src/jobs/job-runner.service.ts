import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

const LEASE_SECONDS = 120;
const RENEW_MS = 30_000;

/**
 * Runs a scheduled job on one server only. Every server's timer fires, but only the one that takes the job's row in
 * `job_locks` does the work. The database's clock decides, so servers whose clocks differ can't both take a turn.
 */
@Injectable()
export class JobRunner {
  private readonly logger = new Logger(JobRunner.name);
  private readonly holder = randomUUID();

  constructor(private readonly prisma: PrismaService) {}

  /** `gapMinutes` is the least time between two starts; keep it a little under the schedule's interval. */
  async run(name: string, gapMinutes: number, work: () => Promise<unknown>) {
    // API servers set this to "false" when a separate worker does the jobs.
    if (process.env.RUN_JOBS === 'false') return;
    let renew: NodeJS.Timeout | undefined;
    try {
      if (!(await this.take(name, gapMinutes))) return;
      renew = setInterval(() => void this.renew(name), RENEW_MS);
      await work();
    } catch (err) {
      this.logger.error(`Job ${name} failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      if (renew) {
        clearInterval(renew);
        await this.release(name);
      }
    }
  }

  private async take(name: string, gapMinutes: number) {
    const taken = await this.prisma.$executeRaw`
      INSERT INTO job_locks (name, holder, "startedAt", "lockedUntil")
      VALUES (${name}, ${this.holder}, now() AT TIME ZONE 'utc', now() AT TIME ZONE 'utc' + make_interval(secs => ${LEASE_SECONDS}::int))
      ON CONFLICT (name) DO UPDATE
      SET holder = excluded.holder, "startedAt" = excluded."startedAt", "lockedUntil" = excluded."lockedUntil"
      WHERE job_locks."lockedUntil" < now() AT TIME ZONE 'utc'
        AND job_locks."startedAt" < now() AT TIME ZONE 'utc' - make_interval(mins => ${gapMinutes}::int)`;
    return taken > 0;
  }

  // A server that dies mid-job stops renewing, so the job is free again after the lease.
  private async renew(name: string) {
    await this.prisma.$executeRaw`
      UPDATE job_locks SET "lockedUntil" = now() AT TIME ZONE 'utc' + make_interval(secs => ${LEASE_SECONDS}::int)
      WHERE name = ${name} AND holder = ${this.holder}`.catch((err: Error) => this.logger.warn(`Could not renew ${name}: ${err.message}`));
  }

  private async release(name: string) {
    await this.prisma.$executeRaw`
      UPDATE job_locks SET "lockedUntil" = now() AT TIME ZONE 'utc'
      WHERE name = ${name} AND holder = ${this.holder}`.catch((err: Error) => this.logger.warn(`Could not release ${name}: ${err.message}`));
  }
}
