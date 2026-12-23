import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { MailService } from './mail.service';
import { ContactInquiryDto } from './dto/contact-inquiry.dto';

@Controller('contact')
export class ContactController {
  constructor(
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 5 }, ip: { ttl: 60_000, limit: 20 } })
  async submit(@Body() dto: ContactInquiryDto) {
    const recipient = this.config.get<string>('SUPPORT_EMAIL')
      ?? this.config.get<string>('MAIL_FROM')
      ?? 'sales@monja.app';
    const companyLine = dto.company?.trim() ? `Company: ${dto.company.trim()}` : 'Company: —';

    await this.mail.send({
      orgId: null,
      to: recipient,
      event: 'marketing.contact_inquiry',
      content: {
        subject: `[Contact] ${dto.topic} — ${dto.firstName} ${dto.lastName}`,
        paragraphs: [
          `From: ${dto.firstName} ${dto.lastName} (${dto.email})`,
          companyLine,
          `Topic: ${dto.topic}`,
          dto.message,
        ],
      },
    });

    return { ok: true };
  }
}
