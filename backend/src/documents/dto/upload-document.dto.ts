import { DocumentCategory } from '@prisma/client';
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_BASE64_LENGTH } from '../documents.logic';

export class UploadDocumentDto {
  @IsEnum(DocumentCategory)
  category!: DocumentCategory;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @IsString()
  @MaxLength(50)
  mimeType!: string;

  @IsString()
  @IsNotEmpty()
  // Room for line breaks some encoders add; the real size is checked after decoding.
  @MaxLength(MAX_BASE64_LENGTH + 100_000)
  dataBase64!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  employeeId?: string;

  /** HR only: a document for the whole company instead of one person. */
  @IsOptional()
  @IsBoolean()
  company?: boolean;
}
