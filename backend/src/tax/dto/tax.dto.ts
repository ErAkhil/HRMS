import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { DeclarationStatus, TaxRegime, TaxSection } from '@prisma/client';
import { PageQueryDto } from '../../common/dto/page-query.dto';

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const MAX_AMOUNT = 100_000_000;

const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

/** A financial year by its starting calendar year: 2026 is FY 2026-27. */
export class FyQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  fy?: number;
}

export class SetRegimeDto {
  @IsIn(Object.values(TaxRegime))
  regime: TaxRegime;
}

export class HrSetRegimeDto extends SetRegimeDto {
  @IsInt()
  @Min(2000)
  @Max(2100)
  fy: number;
}

export class CreateDeclarationDto {
  @IsIn(Object.values(TaxSection))
  section: TaxSection;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(MAX_AMOUNT)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  /** Rent only: whether the rented home is in a metro city (50% of basic instead of 40%). */
  @IsOptional()
  @IsBoolean()
  metroCity?: boolean;

  @IsOptional()
  @Transform(upper)
  @IsString()
  @Matches(PAN, { message: 'landlordPan must look like ABCDE1234F' })
  landlordPan?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  documentId?: string;
}

/** Every field optional; documentId and landlordPan may be null to clear them. */
export class UpdateDeclarationDto {
  @IsOptional()
  @IsIn(Object.values(TaxSection))
  section?: TaxSection;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(MAX_AMOUNT)
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsBoolean()
  metroCity?: boolean;

  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @Transform(upper)
  @IsString()
  @Matches(PAN, { message: 'landlordPan must look like ABCDE1234F' })
  landlordPan?: string | null;

  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(64)
  documentId?: string | null;
}

export class ReviewDeclarationDto {
  @IsIn([DeclarationStatus.APPROVED, DeclarationStatus.REJECTED])
  status: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  approvedAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewNote?: string;
}

export class DeclarationsQueryDto extends PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  fy?: number;

  @IsOptional()
  @IsIn(Object.values(DeclarationStatus))
  status?: DeclarationStatus;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  employeeId?: string;
}

export class TaxPeopleQueryDto extends PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  fy?: number;
}

export class PriorIncomeDto {
  @IsInt()
  @Min(2000)
  @Max(2100)
  fy: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  gross: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  tds: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  pf: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  professionalTax: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
