import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { compare } from '../common/utils/password-hash';
import { Prisma } from '@prisma/client';
import type { JwtPayload } from './types/jwt-payload.type';
import { GoogleTokenVerifier } from './google-token.verifier';
import { RevokedSessionsService, revokedSessionKey } from './revoked-sessions.service';

/**
 * Signed-out sign-ins are kept in the sessions table (unused by the web app, which keeps its session in a cookie),
 * so every API server sees them, with or without Redis, and they survive a restart. A token from before sign-ins
 * had an id is revoked by its own hash. The sign-in's access tokens stop at once too (RevokedSessionsService).
 */
const revocationKey = (payload: JwtPayload, token: string) =>
  revokedSessionKey(payload.sid ?? createHash('sha256').update(token).digest('hex'));

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly google: GoogleTokenVerifier,
    private readonly revoked: RevokedSessionsService,
  ) {
    if (!config.get<string>('JWT_REFRESH_SECRET')) throw new Error('JWT_REFRESH_SECRET is not set');
  }

  private buildPayload(
    user: { id: string; email: string; role: JwtPayload['role']; orgId: string; tokenVersion: number },
    org: { name: string; plan: JwtPayload['plan'] },
    employeeId: string | null,
    sid: string = randomUUID(),
  ): JwtPayload {
    return {
      sub: user.id,
      email: user.email,
      role: user.role,
      orgId: user.orgId,
      orgName: org.name,
      plan: org.plan,
      employeeId,
      tv: user.tokenVersion,
      sid,
    };
  }

  private tokensFor(payload: JwtPayload) {
    return { accessToken: this.signAccess(payload), refreshToken: this.signRefresh(payload) };
  }

  async issueTokens(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { org: { select: { name: true, plan: true } }, employee: { select: { id: true } } },
    });
    if (!user?.isActive) throw new UnauthorizedException();
    return this.tokensFor(this.buildPayload(user, user.org, user.employee?.id ?? null));
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: {
        org: { select: { name: true, plan: true } },
        employee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
      },
    });

    if (!user?.isActive) throw new UnauthorizedException('Invalid credentials');

    const valid = await compare(password, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const payload = this.buildPayload(user, user.org, user.employee?.id ?? null);

    return {
      ...this.tokensFor(payload),
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        orgId: user.orgId,
        orgName: user.org.name,
        plan: user.org.plan,
        employeeId: user.employee?.id ?? null,
        name: user.employee ? `${user.employee.firstName} ${user.employee.lastName}` : null,
        avatarUrl: user.employee?.avatarUrl ?? null,
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  private verifyRefresh(refreshToken: string): JwtPayload | null {
    try {
      return this.jwt.verify<JwtPayload>(refreshToken, { secret: this.config.get<string>('JWT_REFRESH_SECRET') });
    } catch {
      return null;
    }
  }

  async refresh(refreshToken: string) {
    const payload = this.verifyRefresh(refreshToken);
    if (!payload) throw new UnauthorizedException('Invalid or expired refresh token');
    const revoked = await this.prisma.session.findUnique({ where: { sessionToken: revocationKey(payload, refreshToken) }, select: { id: true } });
    if (revoked) throw new UnauthorizedException('Invalid or expired refresh token');

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { org: { select: { name: true, plan: true } }, employee: { select: { id: true } } },
    });
    if (!user?.isActive || (payload.tv ?? 0) !== user.tokenVersion) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    return this.tokensFor(this.buildPayload(user, user.org, user.employee?.id ?? null, payload.sid));
  }

  /** Ends one sign-in on the server: its refresh tokens, earlier ones included, stop working. Other devices stay in. */
  async logout(refreshToken: string) {
    const payload = this.verifyRefresh(refreshToken);
    // An expired or forged token can't be used anyway.
    if (!payload?.sub) return;
    const now = new Date();
    const expires = new Date((payload.exp ?? now.getTime() / 1000 + 7 * 86_400) * 1000);
    const sessionToken = revocationKey(payload, refreshToken);
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { userId: payload.sub, expires: { lt: now } } }),
      this.prisma.session.createMany({ data: [{ sessionToken, userId: payload.sub, expires }], skipDuplicates: true }),
    ]).catch((err: unknown) => {
      // The account may have been deleted since; its tokens are dead then anyway.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003')) throw err;
    });
    if (payload.sid) await this.revoked.revoke(payload.sub, payload.sid);
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        org: { select: { name: true, plan: true } },
        employee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, title: true } },
      },
    });

    if (!user) throw new UnauthorizedException();

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      orgId: user.orgId,
      orgName: user.org.name,
      plan: user.org.plan,
      employee: user.employee ?? null,
    };
  }

  async googleSignIn(idToken: string) {
    const email = await this.google.verifiedEmail(idToken);
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        org: { select: { name: true, plan: true } },
        employee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
      },
    });

    if (!user?.isActive) throw new UnauthorizedException('No account found for this Google email. Contact your HR admin.');

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const payload = this.buildPayload(user, user.org, user.employee?.id ?? null);

    return {
      ...this.tokensFor(payload),
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        orgId: user.orgId,
        orgName: user.org.name,
        plan: user.org.plan,
        employeeId: user.employee?.id ?? null,
        name: user.employee ? `${user.employee.firstName} ${user.employee.lastName}` : null,
        avatarUrl: user.employee?.avatarUrl ?? null,
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  private signAccess(payload: JwtPayload) {
    return this.jwt.sign(payload, {
      secret: this.config.get<string>('JWT_ACCESS_SECRET'),
      expiresIn: (this.config.get<string>('JWT_ACCESS_EXPIRES') ?? '15m') as JwtSignOptions['expiresIn'],
    });
  }

  private signRefresh(payload: JwtPayload) {
    return this.jwt.sign(payload, {
      secret: this.config.get<string>('JWT_REFRESH_SECRET'),
      expiresIn: (this.config.get<string>('JWT_REFRESH_EXPIRES') ?? '7d') as JwtSignOptions['expiresIn'],
    });
  }
}
