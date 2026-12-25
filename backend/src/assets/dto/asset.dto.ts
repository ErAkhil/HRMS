import { AssetCategory, AssetStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsEnum, IsIn, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto';
import { SETTABLE_STATUSES, type SettableStatus } from '../assets.logic';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SaveAssetDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  tag: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsEnum(AssetCategory)
  category: AssetCategory;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  serialNumber?: string;

  @IsOptional()
  @IsDateString()
  purchaseDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  // The most the assets.cost column can hold.
  @Max(9_999_999_999.99)
  cost?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class AssetStatusDto {
  @IsIn(SETTABLE_STATUSES)
  status: SettableStatus;
}

export class AssignAssetDto {
  @IsString()
  @MinLength(1)
  employeeId: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ReturnAssetDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  condition?: string;

  /** A damaged return can go straight to repair. */
  @IsOptional()
  @IsIn(['AVAILABLE', 'IN_REPAIR'])
  nextStatus?: 'AVAILABLE' | 'IN_REPAIR';
}

export class AssetsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(AssetStatus)
  status?: AssetStatus;

  @IsOptional()
  @IsEnum(AssetCategory)
  category?: AssetCategory;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  assignedTo?: string;

  @IsOptional()
  @IsIn(['true'])
  heldByFormer?: 'true';
}
