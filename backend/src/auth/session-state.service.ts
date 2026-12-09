import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type SessionState = { active: boolean; tokenVersion: number; mustChangePassword: boolean };

// Revocation must bite immediately, not when a 15-minute access token expires. The short cache keeps
// this to roughly one lookup per active user per half minute; writers call invalidate() so their own
// changes take effect on the very next request.
const CACHE_MS = 30_000;
const MISSING: SessionState = { active: false, tokenVersion: -1, mustChangePassword: false };

@Injectable()
export class SessionStateService {
  private readonly cache = new Map<string, { state: SessionState; until: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<SessionState> {
    const cached = this.cache.get(userId);
    if (cached && cached.until > Date.now()) return cached.state;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true, tokenVersion: true, mustChangePassword: true },
    });
    const state = user
      ? { active: user.isActive, tokenVersion: user.tokenVersion, mustChangePassword: user.mustChangePassword }
      : MISSING;
    this.cache.set(userId, { state, until: Date.now() + CACHE_MS });
    return state;
  }

  invalidate(...userIds: string[]) {
    for (const id of userIds) this.cache.delete(id);
  }
}
