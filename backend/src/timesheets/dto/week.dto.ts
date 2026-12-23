import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class WeekQueryDto {
  @IsOptional()
  @Matches(DAY, { message: 'week must be a date like 2026-12-21' })
  week?: string;
}

export class SubmitWeekDto {
  @Matches(DAY, { message: 'week must be a date like 2026-12-21' })
  week: string;
}

export class TimesheetRowDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  projectId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  taskId?: string | null;

  @IsBoolean()
  billable: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;

  /** Minutes for Monday to Sunday. */
  @IsArray()
  @ArrayMinSize(7)
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(1440, { each: true })
  minutes: number[];
}

export class SaveWeekDto {
  @Matches(DAY, { message: 'week must be a date like 2026-12-21' })
  week: string;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TimesheetRowDto)
  rows: TimesheetRowDto[];
}
