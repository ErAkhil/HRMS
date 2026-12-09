import { IsIn, IsNotEmpty, IsString } from 'class-validator';

export class InitiateDmCallDto {
  @IsString()
  @IsNotEmpty()
  conversationId: string;

  @IsIn(['audio', 'video'])
  callType: 'audio' | 'video';
}
