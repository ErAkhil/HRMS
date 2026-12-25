import { IsEmail, IsString, IsOptional, IsNumber, IsEnum, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { UserRole } from '@prisma/client';
import { MAX_SALARY } from './salary-limit';
import { RequiredText } from './text-fields';

export class CreateEmployeeDto {
  @RequiredText(100)
  firstName: string;

  @RequiredText(100)
  lastName: string;

  @IsEmail()
  email: string;

  @RequiredText(150)
  title: string;

  @IsOptional()
  @IsString()
  departmentId?: string;

  @IsOptional()
  @IsString()
  employmentType?: string;

  /** YYYY-MM-DD; the range is checked by startDateRefusal() in the service. */
  @IsString()
  @MaxLength(10)
  startDate: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_SALARY)
  salary: number;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  managerId?: string;
}
