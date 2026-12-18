import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { EmailLogController } from './email-log.controller';
import { ContactController } from './contact.controller';

@Global()
@Module({
  providers: [MailService],
  controllers: [EmailLogController, ContactController],
  exports: [MailService],
})
export class MailModule {}
