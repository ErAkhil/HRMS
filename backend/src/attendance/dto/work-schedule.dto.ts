import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export class CreateWorkScheduleDto {
  @IsString()
  @Length(1, 60)
  name: string;

  @Matches(HHMM, { message: 'startTime must be HH:MM (24-hour)' })
  startTime: string;

  @Matches(HHMM, { message: 'endTime must be HH:MM (24-hour)' })
  endTime: string;

  @IsInt()
  @Min(0)
  @Max(600)
  breakMinutes: number;

  @IsInt()
  @Min(0)
  @Max(240)
  lateGraceMinutes: number;

  @IsInt()
  @Min(0)
  @Max(240)
  earlyGraceMinutes: number;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class AssignWorkScheduleDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  employeeIds: string[];
}

export class AssignScheduleBodyDto extends AssignWorkScheduleDto {
  /** Omit or null to move the employees back to the default schedule. */
  @IsOptional()
  @IsString()
  scheduleId?: string | null;
}
