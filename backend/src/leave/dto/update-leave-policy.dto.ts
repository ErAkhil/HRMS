import { IsBoolean, IsIn, IsNumber, IsOptional, Max, Min } from 'class-validator';

const halfDays = { maxDecimalPlaces: 1 };

export class UpdateLeavePolicyDto {
  @IsOptional() @IsNumber(halfDays) @Min(0) @Max(366)
  allowance?: number;

  @IsOptional() @IsBoolean()
  unlimited?: boolean;

  @IsOptional() @IsBoolean()
  paid?: boolean;

  @IsOptional() @IsBoolean()
  requiresApproval?: boolean;

  @IsOptional() @IsBoolean()
  active?: boolean;

  @IsOptional() @IsIn(['YEARLY', 'MONTHLY'])
  accrual?: 'YEARLY' | 'MONTHLY';

  @IsOptional() @IsBoolean()
  prorate?: boolean;

  @IsOptional() @IsNumber(halfDays) @Min(0) @Max(366)
  carryForwardMax?: number;
}

export class UpdateLeaveWindowDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 0 }) @Min(0) @Max(365)
  leaveBackdateDays?: number;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 0 }) @Min(0) @Max(730)
  leaveAheadDays?: number;
}
