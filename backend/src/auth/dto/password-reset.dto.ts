import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ForgotPasswordDto {
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Invalid reset token' })
  token: string;

  // bcrypt silently ignores bytes past 72
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword: string;
}
