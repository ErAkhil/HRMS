import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, Matches, MaxLength } from 'class-validator';
import { MAX_BATCH } from '../invitation.logic';

const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;

export class SendInvitationsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BATCH)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  userIds: string[];
}

export class InvitationStatusDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.split(',').map((v) => v.trim()).filter(Boolean) : value))
  @IsArray()
  // May be empty: a page showing nobody still needs the company's count of people not invited.
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  userIds: string[];
}

export class CheckInvitationDto {
  @Matches(TOKEN, { message: 'Invalid invitation link' })
  token: string;
}

export class AcceptInvitationDto {
  @Matches(TOKEN, { message: 'Invalid invitation link' })
  token: string;

  @IsString()
  @MaxLength(128)
  password: string;
}
