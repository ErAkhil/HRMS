import type { RedisService } from '../redis/redis.service';
import { RequestCounter } from './request-counter';

const MINUTE = 60_000;
const local = () => new RequestCounter({ client: null } as unknown as RedisService);

describe('RequestCounter', () => {
  beforeEach(() => jest.useFakeTimers({ now: 0 }));
  afterEach(() => jest.useRealTimers());

  it('blocks after the limit and lets the caller back in when the block ends', async () => {
    const counter = local();
    const hit = () => counter.increment('a', MINUTE, 2, MINUTE, 'default');
    expect((await hit()).isBlocked).toBe(false);
    expect((await hit()).isBlocked).toBe(false);
    jest.setSystemTime(30_000);
    expect(await hit()).toMatchObject({ isBlocked: true, timeToBlockExpire: 60 });
    jest.setSystemTime(80_000);
    expect(await hit()).toMatchObject({ isBlocked: true, timeToBlockExpire: 10 });
    jest.setSystemTime(90_001);
    expect(await hit()).toMatchObject({ isBlocked: false, totalHits: 1 });
  });

  it('keeps callers and limits apart', async () => {
    const counter = local();
    await counter.increment('a', MINUTE, 1, MINUTE, 'default');
    expect((await counter.increment('a', MINUTE, 1, MINUTE, 'default')).isBlocked).toBe(true);
    expect((await counter.increment('b', MINUTE, 1, MINUTE, 'default')).isBlocked).toBe(false);
    expect((await counter.increment('a', MINUTE, 1, MINUTE, 'ip')).isBlocked).toBe(false);
  });

  it('forgets callers whose window has passed', async () => {
    const counter = local();
    for (let i = 0; i < 100; i++) await counter.increment(`c${i}`, MINUTE, 5, MINUTE, 'ip');
    jest.setSystemTime(2 * MINUTE);
    await counter.increment('new', MINUTE, 5, MINUTE, 'ip');
    expect((counter as unknown as { local: Map<string, unknown> }).local.size).toBe(1);
  });

  it('still counts on this server while Redis is down', async () => {
    const down = { client: { eval: jest.fn().mockRejectedValue(new Error('down')) } } as unknown as RedisService;
    const counter = new RequestCounter(down);
    jest.spyOn((counter as unknown as { logger: { warn: () => void } }).logger, 'warn').mockImplementation(() => undefined);
    await counter.increment('a', MINUTE, 1, MINUTE, 'default');
    expect((await counter.increment('a', MINUTE, 1, MINUTE, 'default')).isBlocked).toBe(true);
  });

  it('leaves a failing Redis alone for a few seconds, then tries it again', async () => {
    const ask = jest.fn().mockRejectedValue(new Error('Command timed out'));
    const counter = new RequestCounter({ client: { eval: ask } } as unknown as RedisService);
    jest.spyOn((counter as unknown as { logger: { warn: () => void } }).logger, 'warn').mockImplementation(() => undefined);
    for (let i = 0; i < 10; i++) await counter.increment('a', MINUTE, 99, MINUTE, 'default');
    expect(ask).toHaveBeenCalledTimes(1);
    jest.setSystemTime(5_001);
    ask.mockResolvedValue([7, 1000]);
    expect((await counter.increment('a', MINUTE, 99, MINUTE, 'default')).totalHits).toBe(7);
  });
});
