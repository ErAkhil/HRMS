import { IsIn, IsNotEmpty, IsString } from 'class-validator';

export class InitiateChannelCallDto {
  @IsString()
  @IsNotEmpty()
  channelId: string;

  @IsIn(['audio', 'video'])
  callType: 'audio' | 'video';
}
