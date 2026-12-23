import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { SetupService } from './setup.service';

// In every plan: the checklist is how a new company finds its way around.
@Controller('setup')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('HR_ADMIN', 'SUPER_ADMIN')
export class SetupController {
  constructor(private readonly setup: SetupService) {}

  @Get('progress')
  progress(@CurrentUser() user: JwtPayload) {
    return this.setup.getProgress(user);
  }

  @Post('dismiss')
  @HttpCode(200)
  dismiss(@CurrentUser() user: JwtPayload) {
    return this.setup.setDismissed(user, true);
  }

  @Post('restore')
  @HttpCode(200)
  restore(@CurrentUser() user: JwtPayload) {
    return this.setup.setDismissed(user, false);
  }
}
