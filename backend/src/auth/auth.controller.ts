import { Controller, Post, Get, Patch, Body, UseGuards, HttpCode, HttpStatus, Req, GoneException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { PreferencesService } from './preferences.service';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { SignupResendDto, SignupStartDto, SignupVerifyDto } from './dto/signup.dto';
import { SignupService } from './signup.service';
import { GoogleSignInDto } from './dto/google-signin.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from './types/jwt-payload.type';

@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private passwords: PasswordService,
    private preferences: PreferencesService,
    private signup: SignupService,
  ) {}

  // 10 attempts a minute per account; the ip limit slows guessing across many accounts
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 10 }, ip: { ttl: 60_000, limit: 200 } })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.email, dto.password);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 20 }, ip: { ttl: 60_000, limit: 1000 } })
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  /** Signing out: the refresh token itself proves which sign-in to end, so no access token is needed. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { ttl: 60_000, limit: 20 }, ip: { ttl: 60_000, limit: 1000 } })
  logout(@Body() dto: RefreshDto) {
    return this.auth.logout(dto.refreshToken);
  }

  @Post('google-signin')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 10 }, ip: { ttl: 60_000, limit: 200 } })
  googleSignIn(@Body() dto: GoogleSignInDto) {
    return this.auth.googleSignIn(dto.idToken);
  }

  /** Replaced by the verified sign-up below; kept only to tell old clients, so nobody can skip the emailed code. */
  @Post('register-org')
  @Throttle({ default: { ttl: 60_000, limit: 5 }, ip: { ttl: 60_000, limit: 20 } })
  registerOrg() {
    throw new GoneException('Sign-up now needs a code sent by email. Use /auth/signup/start.');
  }

  // A few codes a minute per address, and an hourly cap per visitor because the address can be varied.
  @Post('signup/start')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 3 }, ip: { ttl: 3_600_000, limit: 20 } })
  signupStart(@Body() dto: SignupStartDto, @Req() req: Request) {
    return this.signup.start(dto, extractIp(req));
  }

  @Post('signup/resend')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 3 }, ip: { ttl: 3_600_000, limit: 20 } })
  signupResend(@Body() dto: SignupResendDto) {
    return this.signup.resend(dto.email, dto.token);
  }

  // Each request also allows only 5 wrong codes; these limits stop guessing across many requests.
  @Post('signup/verify')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { ttl: 60_000, limit: 10 }, ip: { ttl: 60_000, limit: 60 } })
  signupVerify(@Body() dto: SignupVerifyDto) {
    return this.signup.verify(dto.email, dto.token, dto.code);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  changePassword(@Body() dto: ChangePasswordDto, @CurrentUser() user: JwtPayload) {
    return this.passwords.changePassword(user.sub, dto.currentPassword, dto.newPassword);
  }

  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  logoutAll(@CurrentUser() user: JwtPayload) {
    return this.passwords.signOutOtherDevices(user.sub);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 5 }, ip: { ttl: 60_000, limit: 60 } })
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    await this.passwords.requestReset(dto.email, extractIp(req));
    return { message: 'If an account exists for that email, a reset link has been sent.' };
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { ttl: 60_000, limit: 10 }, ip: { ttl: 60_000, limit: 60 } })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.passwords.resetWithToken(dto.token, dto.newPassword);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getMe(@CurrentUser() user: JwtPayload) {
    return this.auth.getMe(user.sub);
  }

  @Get('preferences')
  @UseGuards(JwtAuthGuard)
  getPreferences(@CurrentUser() user: JwtPayload) {
    return this.preferences.getForUser(user.sub);
  }

  @Patch('preferences')
  @UseGuards(JwtAuthGuard)
  updatePreferences(@Body() dto: UpdatePreferencesDto, @CurrentUser() user: JwtPayload) {
    return this.preferences.updateForUser(user.sub, dto);
  }
}
