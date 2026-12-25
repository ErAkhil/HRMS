import { IsString, IsInt, IsPositive, IsOptional, IsArray, IsDateString, IsNotEmpty, IsUrl, Max, MaxLength } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { MAX_MEETING_MINS } from '../meetings.logic';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimOrDrop = ({ value }: { value: unknown }) => {
  const text = trim({ value });
  return text === '' || text === null ? undefined : text;
};

export class CreateMeetingDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Title is required' })
  @MaxLength(200)
  title: string;

  @IsString()
  @MaxLength(50)
  type: string;

  @IsDateString()
  date: string;

  @IsString()
  time: string;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @Max(MAX_MEETING_MINS)
  durationMins: number;

  @IsString()
  @MaxLength(50)
  platform: string;

  // The web app opens this link; anything but a web address (javascript:, data:) could run in the viewer's tab.
  @IsOptional()
  @Transform(trimOrDrop)
  @IsString()
  @MaxLength(2000)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false }, { message: 'The meeting link must start with http:// or https://' })
  meetingUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  agenda?: string;

  @IsArray()
  @IsString({ each: true })
  participantIds: string[];
}
