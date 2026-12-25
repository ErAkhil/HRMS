import { IsEnum, IsNumber, IsString, Max, Min, MinLength, IsDateString, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class SubmitClaimDto {
  @IsEnum(['TRAVEL', 'MEALS', 'EQUIPMENT', 'MEDICAL', 'TRAINING', 'OTHER'])
  category: 'TRAVEL' | 'MEALS' | 'EQUIPMENT' | 'MEDICAL' | 'TRAINING' | 'OTHER';

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  // The most the claims.amount column can hold.
  @Max(99_999_999.99)
  amount: number;

  @IsDateString()
  date: string;

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  description: string;
}
