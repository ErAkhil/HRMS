import { LetterKind } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class LetterTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsEnum(LetterKind)
  kind!: LetterKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20_000)
  body!: string;
}
