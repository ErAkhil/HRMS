import { Global, Module } from '@nestjs/common';
import { RevokedSessionsService } from './revoked-sessions.service';
import { SessionStateService } from './session-state.service';

@Global()
@Module({
  providers: [SessionStateService, RevokedSessionsService],
  exports: [SessionStateService, RevokedSessionsService],
})
export class SessionModule {}
