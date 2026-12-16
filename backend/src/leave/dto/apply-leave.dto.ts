import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { HalfDayPeriod, LeaveType } from '@prisma/client';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ApplyLeaveDto {
  @IsEnum(LeaveType)
  leaveType: LeaveType;

  @Matches(DAY, { message: 'startDate must be YYYY-MM-DD' })
  startDate: string;

  @Matches(DAY, { message: 'endDate must be YYYY-MM-DD' })
  endDate: string;

  @IsOptional()
  @IsBoolean()
  halfDay?: boolean;

  @ValidateIf((o: ApplyLeaveDto) => o.halfDay === true)
  @IsEnum(HalfDayPeriod)
  halfDayPeriod?: HalfDayPeriod;

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason: string;
}

/** Same fields without the reason: used to preview the day count and balance before submitting. */
export class PreviewLeaveDto {
  @IsEnum(LeaveType)
  leaveType: LeaveType;

  @Matches(DAY, { message: 'startDate must be YYYY-MM-DD' })
  startDate: string;

  @Matches(DAY, { message: 'endDate must be YYYY-MM-DD' })
  endDate: string;

  @IsOptional()
  @IsBoolean()
  halfDay?: boolean;

  @IsOptional()
  @IsIn(['FIRST', 'SECOND'])
  halfDayPeriod?: HalfDayPeriod;
}

export class DecideLeaveDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
