import { IsOptional, IsString, MaxLength } from 'class-validator';

export class DeactivateEmployeeDto {
  /** Who the departing person's active reports move to; null leaves them without a manager; left out, their own manager. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  reassignTo?: string | null;
}
