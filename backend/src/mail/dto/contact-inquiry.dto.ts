import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ContactInquiryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  company?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  topic: string;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  message: string;
}
