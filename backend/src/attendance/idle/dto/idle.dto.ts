import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, MaxLength,
} from 'class-validator';
import { IdleCategory, IdleSource } from '@prisma/client';

export class HeartbeatDto {
  @IsIn(['system', 'limited'])
  mode: 'system' | 'limited';
}

export class IdleSpanDto {
  @IsDateString()
  start: string;

  @IsDateString()
  end: string;
}

export class IdleAnswerDto extends IdleSpanDto {
  @IsEnum(IdleCategory)
  category: IdleCategory;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @IsEnum(IdleSource)
  source: IdleSource;
}

export class IdleSettingsDto {
  @IsInt()
  idleMinutes: number;

  @IsInt()
  idleAlertMinutes: number;
}

export class IdleExemptDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  employeeIds: string[];

  @IsBoolean()
  exempt: boolean;
}
