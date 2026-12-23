import { IsString, IsInt, IsPositive, IsOptional, IsArray, IsDateString, Max, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';
import { MAX_MEETING_MINS } from '../meetings.logic';

export class CreateMeetingDto {
  @IsString()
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

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  meetingUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  agenda?: string;

  @IsArray()
  @IsString({ each: true })
  participantIds: string[];
}
