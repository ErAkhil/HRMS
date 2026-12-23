import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { GoogleTokenVerifier } from './google-token.verifier';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { PasswordService } from './password.service';
import { PreferencesService } from './preferences.service';
import { SignupService } from './signup.service';
import { OrganizationsModule } from '../organizations/organizations.module';

@Module({
  imports: [
    PassportModule,
    JwtModule.register({}),
    OrganizationsModule,
  ],
  providers: [AuthService, PasswordService, PreferencesService, SignupService, JwtStrategy, GoogleTokenVerifier],
  controllers: [AuthController],
  exports: [AuthService],
})
export class AuthModule {}
