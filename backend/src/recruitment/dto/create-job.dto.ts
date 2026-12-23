import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export const JOB_TYPES = ['Full-time', 'Part-time', 'Contract', 'Intern'] as const;

const Trim = () => Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class CreateJobDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  department: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  location: string;

  @IsIn(JOB_TYPES)
  type: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  requirements?: string | null;
}
