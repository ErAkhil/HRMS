import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { MAX_IMPORT_ROWS } from '../employee-import.logic';

/** Every value is optional text here, so a bad row comes back as that row's error instead of failing the request. */
export class ImportRowDto {
  @IsOptional() @IsString() @MaxLength(100) firstName?: string;
  @IsOptional() @IsString() @MaxLength(100) lastName?: string;
  @IsOptional() @IsString() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(40) role?: string;
  @IsOptional() @IsString() @MaxLength(150) title?: string;
  @IsOptional() @IsString() @MaxLength(100) department?: string;
  @IsOptional() @IsString() @MaxLength(254) managerEmail?: string;
  @IsOptional() @IsString() @MaxLength(20) joinDate?: string;
  @IsOptional() @IsString() @MaxLength(30) annualSalary?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
}

export class ImportEmployeesDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_IMPORT_ROWS)
  @ValidateNested({ each: true })
  @Type(() => ImportRowDto)
  rows: ImportRowDto[];

  /** Another company, for a super admin setting up a company that has no admin yet. Left out: the caller's own. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  orgId?: string;
}
