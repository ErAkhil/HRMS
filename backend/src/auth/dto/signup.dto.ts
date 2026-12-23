import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class SignupStartDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  companyName: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  firstName: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  lastName: string;

  @Transform(lower)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

/** Returned by signup/start, so only the browser that started a sign-up can finish it or have its code sent again. */
class SignupTokenDto {
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Start the sign-up again' })
  token: string;
}

export class SignupVerifyDto extends SignupTokenDto {
  @Transform(lower)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @Transform(trim)
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code from the email' })
  code: string;
}

export class SignupResendDto extends SignupTokenDto {
  @Transform(lower)
  @IsEmail()
  @MaxLength(254)
  email: string;
}
