import type { PrismaService } from '../prisma/prisma.service';
import { JobRunner } from './job-runner.service';

function setup(taken: number) {
  const execute = jest.fn().mockResolvedValue(taken);
  const runner = new JobRunner({ $executeRaw: execute } as unknown as PrismaService);
  jest.spyOn((runner as unknown as { logger: { error: () => void } }).logger, 'error').mockImplementation(() => undefined);
  return { runner, execute };
}

describe('JobRunner', () => {
  const before = process.env.RUN_JOBS;
  afterEach(() => { if (before === undefined) delete process.env.RUN_JOBS; else process.env.RUN_JOBS = before; });

  it('does the work when this server gets the job, then frees it', async () => {
    const { runner, execute } = setup(1);
    const work = jest.fn().mockResolvedValue(undefined);
    await runner.run('job', 10, work);
    expect(work).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('does nothing when another server has it', async () => {
    const { runner, execute } = setup(0);
    const work = jest.fn();
    await runner.run('job', 10, work);
    expect(work).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('frees the job and does not throw when the work fails', async () => {
    const { runner, execute } = setup(1);
    await expect(runner.run('job', 10, () => Promise.reject(new Error('no')))).resolves.toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('leaves jobs to the worker when RUN_JOBS is false', async () => {
    process.env.RUN_JOBS = 'false';
    const { runner, execute } = setup(1);
    await runner.run('job', 10, jest.fn());
    expect(execute).not.toHaveBeenCalled();
  });
});
