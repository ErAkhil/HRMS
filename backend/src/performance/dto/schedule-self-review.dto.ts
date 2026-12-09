import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';

export class ScheduleSelfReviewDto {
  @IsString()
  @IsNotEmpty()
  type: string;

  @IsString()
  @IsNotEmpty()
  period: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
