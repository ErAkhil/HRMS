import { Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from './mail.service';

@Controller('email-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('HR_ADMIN', 'SUPER_ADMIN')
export class EmailLogController {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}

  @Get()
  async list(@CurrentUser() user: JwtPayload, @Query('take') take?: string) {
    const limit = Math.min(Math.max(Number(take) || 100, 1), 500);
    const rows = await this.prisma.emailLog.findMany({
      where: { orgId: user.orgId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return {
      configured: this.mail.configured,
      items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    };
  }

  @Post('test')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 3 } })
  async sendTest(@CurrentUser() user: JwtPayload) {
    const log = await this.mail.send({
      orgId: user.orgId,
      to: user.email,
      event: 'email.test',
      content: {
        subject: 'Test email from your HR system',
        paragraphs: ['This is a test message. If you can read it, outgoing email is working.'],
      },
    });
    return { status: log?.status ?? 'FAILED', configured: this.mail.configured };
  }
}
