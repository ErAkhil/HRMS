import { IsBoolean, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class UpdateAttendanceSettingsDto {
  @IsOptional()
  @IsBoolean()
  requireLocation?: boolean;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(12)
  minHours?: number;

  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(1440)
  compOffFullDayMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  compOffHalfDayMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(730)
  compOffValidDays?: number;
}
