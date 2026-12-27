import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { RevokedSessionsService } from '../revoked-sessions.service';
import { SessionStateService } from '../session-state.service';
import type { JwtPayload } from '../types/jwt-payload.type';

// While a temporary password is in force the account may only replace it.
const ALLOWED_WHILE_MUST_CHANGE = ['/auth/change-password', '/auth/me'];

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly sessions: SessionStateService,
    private readonly revoked: RevokedSessionsService,
  ) {
    const secret = config.get<string>('JWT_ACCESS_SECRET');
    if (!secret) throw new Error('JWT_ACCESS_SECRET is not set');

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
      passReqToCallback: true,
    });
  }

  async validate(req: Request, payload: JwtPayload): Promise<JwtPayload> {
    if (!payload.sub) throw new UnauthorizedException();

    const [state, signedOut] = await Promise.all([this.sessions.get(payload.sub), this.revoked.isRevoked(payload.sid)]);
    if (!state.active) throw new UnauthorizedException('Account is deactivated');
    if (signedOut || (payload.tv ?? 0) !== state.tokenVersion) throw new UnauthorizedException('Session has been signed out');

    if (state.mustChangePassword) {
      const path = req.path.endsWith('/') ? req.path.slice(0, -1) : req.path;
      if (!ALLOWED_WHILE_MUST_CHANGE.some((p) => path.endsWith(p))) {
        throw new ForbiddenException({ message: 'You must change your password first', code: 'PASSWORD_CHANGE_REQUIRED' });
      }
    }
    // The token's role is as old as the token; a role change has to apply to the very next request.
    return { ...payload, role: state.role };
  }
}
