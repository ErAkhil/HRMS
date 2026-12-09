import { IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword: string;

  // bcrypt silently ignores bytes past 72
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword: string;
}
