import type { PrismaService } from '../prisma/prisma.service';
import { visibleChannels } from '../collaboration/channel-access';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

const CACHE_MS = 60_000;

export type SignalTarget = { targetId?: unknown; channelId?: unknown };

export const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 64;

/**
 * Which rooms one connected socket may signal. A call sends dozens of ICE candidates, so a granted check is
 * remembered for a minute; a refused one is not, because the person may be added to the channel at any time.
 */
export class SocketReach {
  private readonly granted = new Map<string, { check: Promise<boolean>; until: number }>();

  constructor(private readonly prisma: PrismaService, private readonly user: Pick<JwtPayload, 'sub' | 'orgId'>) {}

  /** The room to emit to, or null when the target is missing, in another company, or a channel this user can't see. */
  async room({ targetId, channelId }: SignalTarget): Promise<string | null> {
    if (isId(targetId)) {
      return this.allowed(`user:${targetId}`, () =>
        this.prisma.user.findFirst({ where: { id: targetId, orgId: this.user.orgId }, select: { id: true } }));
    }
    if (isId(channelId)) {
      return this.allowed(`channel:${channelId}`, () =>
        this.prisma.channel.findFirst({ where: { AND: [visibleChannels(this.user), { id: channelId }] }, select: { id: true } }));
    }
    return null;
  }

  private async allowed(room: string, lookup: () => Promise<{ id: string } | null>): Promise<string | null> {
    let entry = this.granted.get(room);
    if (!entry || entry.until <= Date.now()) {
      // The pending check is shared, so a candidate sent right after its offer can't overtake it.
      entry = { check: lookup().then((row) => row !== null), until: Date.now() + CACHE_MS };
      this.granted.set(room, entry);
    }
    let ok = false;
    try {
      ok = await entry.check;
    } finally {
      if (!ok && this.granted.get(room) === entry) this.granted.delete(room);
    }
    return ok ? room : null;
  }

  /** Drops a remembered grant, as when the person leaves the channel. */
  forget(room: string) {
    this.granted.delete(room);
  }
}
