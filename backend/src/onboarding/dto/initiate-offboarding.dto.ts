import { IsDateString, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class InitiateOffboardingDto {
  @IsString()
  @IsNotEmpty()
  employeeId: string;

  @IsDateString()
  lastWorkingDay: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
