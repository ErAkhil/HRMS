import type { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import { SessionStateService } from './session-state.service';

it('a deactivation on one server is respected by the others at once', async () => {
  const user = { isActive: true, tokenVersion: 0, mustChangePassword: false, role: 'EMPLOYEE' };
  const prisma = { user: { findUnique: jest.fn(() => Promise.resolve({ ...user })) } } as unknown as PrismaService;
  const servers: ((ids: unknown) => void)[] = [];
  const connect = () => {
    const own = servers.length;
    return new SessionStateService(prisma, {
      subscribe: (_: string, handler: (ids: unknown) => void) => servers.push(handler),
      publish: (_: string, ids: unknown) => servers.forEach((handler, i) => { if (i !== own) handler(ids); }),
    } as unknown as RedisService);
  };
  const [one, two] = [connect(), connect()];
  const dropped = jest.fn();
  two.onInvalidate(dropped);
  expect((await two.get('u')).active).toBe(true);

  user.isActive = false;
  one.invalidate('u');
  expect((await two.get('u')).active).toBe(false);
  expect(dropped).toHaveBeenCalledWith(['u']);
});
