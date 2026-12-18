import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import { PrismaService } from '../prisma/prisma.service';
import { renderMail, type MailContent } from './mail-layout';

export interface SendMailInput {
  orgId: string | null;
  to: string | string[];
  cc?: string | string[];
  event: string;
  content: MailContent;
}

function normalize(list: string | string[] | undefined) {
  const values = (Array.isArray(list) ? list : [list ?? '']).map((v) => v.trim().toLowerCase()).filter(Boolean);
  return [...new Set(values)];
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter<SMTPTransport.SentMessageInfo, SMTPTransport.Options> | null = null;

  constructor(private readonly config: ConfigService, private readonly prisma: PrismaService) {}

  get configured() {
    return Boolean(this.config.get<string>('SMTP_HOST'));
  }

  get appUrl() {
    return (this.config.get<string>('APP_URL') ?? 'http://localhost:3002').replace(/\/+$/, '');
  }

  /**
   * Never throws: a mail outage must not fail the business action that triggered it.
   * Without SMTP_HOST the message is only recorded in the email log (status LOGGED).
   */
  async send(input: SendMailInput) {
    const to = normalize(input.to);
    if (!to.length) return null;
    const cc = normalize(input.cc).filter((addr) => !to.includes(addr));
    const org = input.orgId
      ? await this.prisma.organization.findUnique({ where: { id: input.orgId }, select: { name: true } }).catch(() => null)
      : null;
    const { subject, html, text } = renderMail(input.content, org?.name);

    let status: 'SENT' | 'LOGGED' | 'FAILED' = 'LOGGED';
    let messageId: string | null = null;
    let error: string | null = null;
    if (this.configured) {
      try {
        const info = await this.transport().sendMail({
          from: this.config.get<string>('MAIL_FROM') ?? 'Monja HRMS <no-reply@localhost>',
          to, cc: cc.length ? cc : undefined, subject, html, text,
        });
        status = 'SENT';
        messageId = info.messageId ?? null;
      } catch (err) {
        status = 'FAILED';
        error = err instanceof Error ? err.message.slice(0, 500) : 'Unknown mail error';
        this.logger.warn(`Email "${input.event}" to ${to.join(', ')} failed: ${error}`);
      }
    } else if (this.config.get<string>('NODE_ENV') !== 'production') {
      // Without SMTP, flows such as password reset are only testable locally if the body is visible somewhere.
      this.logger.log(`[log-only email] ${input.event} → ${to.join(', ')}\n${text}`);
    }

    return this.prisma.emailLog
      .create({ data: { orgId: input.orgId, to: to.join(', '), cc: cc.join(', ') || null, subject, event: input.event, status, error, messageId } })
      .catch((err: unknown) => {
        this.logger.error(`Could not write email log: ${err instanceof Error ? err.message : String(err)}`);
        return null;
      });
  }

  private transport() {
    if (!this.transporter) {
      const port = Number(this.config.get<string>('SMTP_PORT') ?? 587);
      const secureEnv = this.config.get<string>('SMTP_SECURE');
      const user = this.config.get<string>('SMTP_USER');
      this.transporter = createTransport({
        host: this.config.get<string>('SMTP_HOST'),
        port,
        secure: secureEnv ? secureEnv === 'true' : port === 465,
        auth: user ? { user, pass: this.config.get<string>('SMTP_PASS') } : undefined,
      });
    }
    return this.transporter;
  }
}
