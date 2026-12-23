import { IsOptional, IsString, IsDateString, Matches, MaxLength } from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class GetAuditLogsDto {
  @IsOptional()
  @IsDateString()
  @Matches(DAY, { message: 'from must be a day (YYYY-MM-DD)' })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Matches(DAY, { message: 'to must be a day (YYYY-MM-DD)' })
  to?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  type?: string;
}
