import { Module } from '@nestjs/common';
import { DmService } from './dm.service';
import { DmCallsService } from './dm-calls.service';
import { DmController } from './dm.controller';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [EventsModule],
  providers: [DmService, DmCallsService],
  controllers: [DmController],
})
export class DmModule {}
