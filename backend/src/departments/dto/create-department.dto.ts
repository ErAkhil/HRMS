import { Transform } from 'class-transformer';
import { IsString, IsNotEmpty, MaxLength, IsOptional, Matches } from 'class-validator';
import { PartialType } from '@nestjs/swagger';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateDepartmentDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'Invalid color hex code' })
  color?: string;

  @IsOptional()
  @IsString()
  headId?: string;
}

export class UpdateDepartmentDto extends PartialType(CreateDepartmentDto) {}
