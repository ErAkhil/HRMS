import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { EventsGateway } from './events.gateway';
import { CallSweepService } from './call-sweep.service';

@Module({
  imports: [JwtModule],
  providers: [EventsGateway, CallSweepService],
  exports: [EventsGateway],
})
export class EventsModule {}
