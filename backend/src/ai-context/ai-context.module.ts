import { Module } from '@nestjs/common';
import { AiContextService } from './ai-context.service';
import { AiContextController } from './ai-context.controller';
import { AttendanceModule } from '../attendance/attendance.module';
import { LeaveModule } from '../leave/leave.module';

@Module({
  imports: [LeaveModule, AttendanceModule],
  providers: [AiContextService],
  controllers: [AiContextController],
})
export class AiContextModule {}
