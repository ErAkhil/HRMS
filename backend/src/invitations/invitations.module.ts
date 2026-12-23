import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { InvitationsService } from './invitations.service';
import { InvitationAcceptService } from './invitation-accept.service';
import { InvitationsController } from './invitations.controller';

@Module({
  imports: [AuditModule],
  providers: [InvitationsService, InvitationAcceptService],
  controllers: [InvitationsController],
  exports: [InvitationsService],
})
export class InvitationsModule {}
