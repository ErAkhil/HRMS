import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { PageQueryDto } from '../common/dto/page-query.dto';
import { LettersService } from './letters.service';
import { LetterTemplateDto } from './dto/letter-template.dto';
import { IssueLetterDto } from './dto/issue-letter.dto';
import { LettersQueryDto } from './dto/letters-query.dto';

@Controller('letters')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class LettersController {
  constructor(private readonly letters: LettersService) {}

  @Get('templates')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  templates(@CurrentUser() user: JwtPayload) {
    return this.letters.templates(user);
  }

  @Post('templates')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  createTemplate(@Body() dto: LetterTemplateDto, @CurrentUser() user: JwtPayload) {
    return this.letters.createTemplate(dto, user);
  }

  @Post('templates/starter')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  addStarterTemplates(@CurrentUser() user: JwtPayload) {
    return this.letters.addStarterTemplates(user);
  }

  @Patch('templates/:id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  updateTemplate(@Param('id') id: string, @Body() dto: LetterTemplateDto, @CurrentUser() user: JwtPayload) {
    return this.letters.updateTemplate(id, dto, user);
  }

  @Delete('templates/:id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  deleteTemplate(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.letters.deleteTemplate(id, user);
  }

  @Get('people')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  people(@Query() query: PageQueryDto, @CurrentUser() user: JwtPayload) {
    return this.letters.people(query.search, user);
  }

  @Post('preview')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  preview(@Body() dto: IssueLetterDto, @CurrentUser() user: JwtPayload) {
    return this.letters.preview(dto, user);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  issue(@Body() dto: IssueLetterDto, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.letters.issue(dto, user, extractIp(req));
  }

  @Get()
  list(@Query() query: LettersQueryDto, @CurrentUser() user: JwtPayload) {
    return this.letters.list(query, user);
  }

  @Get(':id')
  get(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.letters.get(id, user);
  }
}
