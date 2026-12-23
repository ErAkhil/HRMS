import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class CreateEntryDto {
  @Matches(DAY, { message: 'date must look like 2026-12-21' })
  date: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  projectId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  taskId?: string | null;

  @IsInt()
  @Min(1)
  @Max(1440)
  minutes: number;

  @IsOptional()
  @IsBoolean()
  billable?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

/** Leave a field out to keep it; send null to clear a project, task or note. */
export class UpdateEntryDto {
  @IsOptional()
  @Matches(DAY, { message: 'date must look like 2026-12-21' })
  date?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  projectId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  taskId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  minutes?: number;

  @IsOptional()
  @IsBoolean()
  billable?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}
