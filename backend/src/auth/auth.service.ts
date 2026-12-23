import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { compare } from '../common/utils/password-hash';
import type { JwtPayload } from './types/jwt-payload.type';
import { GoogleTokenVerifier } from './google-token.verifier';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly google: GoogleTokenVerifier,
  ) {
    if (!config.get<string>('JWT_REFRESH_SECRET')) throw new Error('JWT_REFRESH_SECRET is not set');
  }

  private buildPayload(
    user: { id: string; email: string; role: JwtPayload['role']; orgId: string; tokenVersion: number },
    org: { name: string; plan: JwtPayload['plan'] },
    employeeId: string | null,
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

  async refresh(refreshToken: string) {
    let payload: JwtPayload;
    try {
      payload = this.jwt.verify<JwtPayload>(refreshToken, { secret: this.config.get<string>('JWT_REFRESH_SECRET') });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { org: { select: { name: true, plan: true } }, employee: { select: { id: true } } },
    });
    if (!user?.isActive || (payload.tv ?? 0) !== user.tokenVersion) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    return this.tokensFor(this.buildPayload(user, user.org, user.employee?.id ?? null));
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
