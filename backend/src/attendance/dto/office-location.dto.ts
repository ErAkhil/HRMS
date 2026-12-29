import { IsString, IsNumber, IsBoolean, IsOptional, Min, Max, MaxLength } from 'class-validator';

export class CreateOfficeLocationDto {
  @IsString()
  name: string;

  @IsString()
  address: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;

  @IsNumber()
  @IsOptional()
  radiusMeters?: number; // Default: 500

  /** State, for professional tax. null clears it. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  state?: string | null;

  /** Professional tax a month for people in this office; 0 = none. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000)
  ptMonthly?: number;

  /** February amount where the state charges more; null = same as ptMonthly. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000)
  ptFebruary?: number | null;
}

export class UpdateOfficeLocationDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  @IsOptional()
  latitude?: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  @IsOptional()
  longitude?: number;

  @IsNumber()
  @IsOptional()
  radiusMeters?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  /** State, for professional tax. null clears it. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  state?: string | null;

  /** Professional tax a month for people in this office; 0 = none. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000)
  ptMonthly?: number;

  /** February amount where the state charges more; null = same as ptMonthly. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000)
  ptFebruary?: number | null;
}

export class OfficeLocationResponseDto {
  id: string;
  orgId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  isActive: boolean;
  state: string | null;
  ptMonthly: number;
  ptFebruary: number | null;
  createdAt: Date;
  updatedAt: Date;
}
