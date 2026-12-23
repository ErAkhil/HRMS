import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { TimesheetStatus } from '@prisma/client';
import { PageQueryDto } from '../../common/dto/page-query.dto';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ApprovalsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(['All', ...Object.values(TimesheetStatus)])
  status?: TimesheetStatus | 'All';
}

export class DecideDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ReportQueryDto {
  @Matches(DAY, { message: 'from must look like 2026-12-01' })
  from: string;

  @Matches(DAY, { message: 'to must look like 2026-12-31' })
  to: string;

  /** A project id, or "none" for hours logged without a project. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  projectId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  employeeId?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === true || value === 'true')
  @IsBoolean()
  includeSubmitted?: boolean;
}
