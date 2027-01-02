import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

const MAX_AMOUNT = 1_000_000_000;

export class TdsChallanDto {
  @IsString()
  @Matches(/^\d{7}$/, { message: 'bsrCode must be 7 digits' })
  bsrCode: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'depositDate must be written YYYY-MM-DD' })
  depositDate: string;

  @IsString()
  @Matches(/^\d{5}$/, { message: 'challanSerial must be 5 digits' })
  challanSerial: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  tax: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  interest?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  fee?: number;
}

export class TdsReturnQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  fy: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  quarter: number;
}

export class TdsReturnFileQueryDto extends TdsReturnQueryDto {
  @IsIn(['challans', 'deductees', 'salary'])
  part: 'challans' | 'deductees' | 'salary';
}
