import { IsDateString, IsEnum, IsNumber, IsOptional, IsString, Max, Min, MinLength, MaxLength } from 'class-validator';
import { Transform, Type } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** The owner fixes a claim while it is still pending; every field is optional. */
export class UpdateClaimDto {
  @IsOptional()
  @IsEnum(['TRAVEL', 'MEALS', 'EQUIPMENT', 'MEDICAL', 'TRAINING', 'OTHER'])
  category?: 'TRAVEL' | 'MEALS' | 'EQUIPMENT' | 'MEDICAL' | 'TRAINING' | 'OTHER';

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99_999_999.99)
  amount?: number;

  @IsOptional()
  @IsDateString()
  date?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  description?: string;
}
