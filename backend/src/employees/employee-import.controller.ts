import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { extractIp } from '../common/utils/extract-ip';
import { EmployeeImportService } from './employee-import.service';
import { ImportEmployeesDto } from './dto/import-employees.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

@Controller('employees/import')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('HR_ADMIN', 'SUPER_ADMIN')
export class EmployeeImportController {
  constructor(private readonly imports: EmployeeImportService) {}

  @Post('preview')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  preview(@Body() dto: ImportEmployeesDto, @CurrentUser() user: JwtPayload) {
    return this.imports.preview(dto, user);
  }

  @Post('commit')
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  commit(@Body() dto: ImportEmployeesDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.imports.commit(dto, user, extractIp(req));
  }
}
