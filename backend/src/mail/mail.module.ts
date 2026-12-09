import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { EmailLogController } from './email-log.controller';

@Global()
@Module({
  providers: [MailService],
  controllers: [EmailLogController],
  exports: [MailService],
})
export class MailModule {}
