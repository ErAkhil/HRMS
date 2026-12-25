import { Module } from '@nestjs/common';
import { CollaborationService } from './collaboration.service';
import { ChannelCallsService } from './channel-calls.service';
import { ChannelMembersService } from './channel-members.service';
import { CollaborationController } from './collaboration.controller';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [EventsModule],
  providers: [CollaborationService, ChannelMembersService, ChannelCallsService],
  controllers: [CollaborationController],
})
export class CollaborationModule {}
