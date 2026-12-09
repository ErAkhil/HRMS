import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { GoogleTokenVerifier } from './google-token.verifier';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { PasswordService } from './password.service';

@Module({
  imports: [
    PassportModule,
    JwtModule.register({}),
  ],
  providers: [AuthService, PasswordService, JwtStrategy, GoogleTokenVerifier],
  controllers: [AuthController],
  exports: [AuthService],
})
export class AuthModule {}
