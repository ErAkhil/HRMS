import { IsString, IsOptional, IsNumber, Max, Min, MaxLength, Matches } from 'class-validator';
import { Type } from 'class-transformer';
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
}
