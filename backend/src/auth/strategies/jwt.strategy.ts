import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import type { JwtPayload } from '../types/jwt-payload.type';

// A deactivated account must lose access immediately, not when its 15-minute token expires.
// The short cache keeps this to roughly one DB lookup per active user per half minute.
const ACTIVE_CACHE_MS = 30_000;

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  private readonly activeCache = new Map<string, { active: boolean; until: number }>();

  constructor(config: ConfigService, private readonly prisma: PrismaService) {
    const secret = config.get<string>('JWT_ACCESS_SECRET');
    if (!secret) throw new Error('JWT_ACCESS_SECRET is not set');

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload> {
    if (!payload.sub) throw new UnauthorizedException();
    if (!(await this.isActive(payload.sub))) throw new UnauthorizedException('Account is deactivated');
    return payload;
  }

  private async isActive(userId: string) {
    const cached = this.activeCache.get(userId);
    if (cached && cached.until > Date.now()) return cached.active;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { isActive: true } });
    const active = !!user?.isActive;
    this.activeCache.set(userId, { active, until: Date.now() + ACTIVE_CACHE_MS });
    return active;
  }
}
