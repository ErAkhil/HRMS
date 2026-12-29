import { IsString, IsOptional, IsNumber, Max, Min, MaxLength, Matches } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { MAX_SALARY } from './salary-limit';
import { RequiredText } from './text-fields';

export class UpdateEmployeeDto {
  @RequiredText(100)
  firstName: string;

  @RequiredText(100)
  lastName: string;

  @RequiredText(150)
  title: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  departmentId?: string;

  @IsOptional()
  @IsString()
  employmentType?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  // The first admin of a new company starts with 0.
  @Min(0)
  @Max(MAX_SALARY)
  salary: number;

  /** The day a salary change takes effect (YYYY-MM-DD); left out, today in the company's time zone. */
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Effective from must be a date written YYYY-MM-DD' })
  salaryEffectiveFrom?: string;

  /** Left out keeps the current manager; null removes it. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  managerId?: string | null;

  /** Left out keeps the value; null or "" clears it. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() || null : value))
  @IsString()
  @Matches(/^[A-Z]{5}\d{4}[A-Z]$/, { message: 'PAN must look like ABCDE1234F' })
  pan?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsString()
  @Matches(/^\d{12}$/, { message: 'UAN must be 12 digits' })
  uan?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsString()
  @Matches(/^\d{10}$/, { message: 'ESI number must be 10 digits' })
  esiNumber?: string | null;

  /** The office whose professional tax applies. Left out keeps it; null removes it. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  officeLocationId?: string | null;
}
