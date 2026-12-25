import { LetterKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class LetterTemplateDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsEnum(LetterKind)
  kind!: LetterKind;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(20_000)
  body!: string;
}
