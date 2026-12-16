import { Module } from '@nestjs/common';
import { AiContextService } from './ai-context.service';
import { AiContextController } from './ai-context.controller';
import { LeaveModule } from '../leave/leave.module';

@Module({
  imports: [LeaveModule],
  providers: [AiContextService],
  controllers: [AiContextController],
})
export class AiContextModule {}
