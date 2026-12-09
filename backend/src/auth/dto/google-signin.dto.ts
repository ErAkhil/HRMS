import { IsJWT } from 'class-validator';

export class GoogleSignInDto {
  @IsJWT()
  idToken: string;
}
