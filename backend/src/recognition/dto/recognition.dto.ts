import { Transform, Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { KudosBadge, SurveyKind } from '@prisma/client';
import { MESSAGE_MAX, MESSAGE_MIN } from '../kudos.logic';
import { COMMENT_MAX } from '../pulse.logic';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class GiveKudosDto {
  @IsString()
  @MaxLength(50)
  toId: string;

  @IsEnum(KudosBadge)
  badge: KudosBadge;

  @Transform(trim)
  @IsString()
  @Length(MESSAGE_MIN, MESSAGE_MAX, { message: `The message must be ${MESSAGE_MIN} to ${MESSAGE_MAX} characters` })
  message: string;
}

export class LeaderboardQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must look like 2026-12' })
  month?: string;
}

export class CreateSurveyDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title: string;

  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  question: string;

  @IsEnum(SurveyKind)
  kind: SurveyKind;

  @IsDateString()
  closesAt: string;
}

export class RespondDto {
  @Type(() => Number)
  @IsInt()
  score: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(COMMENT_MAX)
  comment?: string;
}
