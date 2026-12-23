import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CompleteReviewDto {
  @IsInt()
  @Min(0)
  @Max(100)
  score: number;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  comments?: string;
}
