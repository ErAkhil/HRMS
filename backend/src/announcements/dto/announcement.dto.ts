import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (value === '' ? null : value);

export class SaveAnnouncementDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(10_000)
  body: string;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresAck?: boolean;

  /** Null or absent means the whole company. */
  @Transform(emptyToNull)
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(50)
  departmentId?: string | null;

  @Transform(emptyToNull)
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @IsDateString()
  expiresAt?: string | null;
}
