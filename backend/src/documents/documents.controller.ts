import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { extractIp } from '../common/utils/extract-ip';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { DocumentsService } from './documents.service';
import { UploadDocumentDto } from './dto/upload-document.dto';
import { DocumentsQueryDto } from './dto/documents-query.dto';

@Controller('documents')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get('mine')
  mine(@CurrentUser() user: JwtPayload) {
    return this.documents.mine(user);
  }

  @Get()
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  list(@Query() query: DocumentsQueryDto, @CurrentUser() user: JwtPayload) {
    return this.documents.list(query, user);
  }

  @Post()
  upload(@Body() dto: UploadDocumentDto, @CurrentUser() user: JwtPayload) {
    return this.documents.upload(dto, user);
  }

  @Get(':id/file')
  async file(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Res({ passthrough: true }) res: Response) {
    const doc = await this.documents.file(id, user);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(doc.data, {
      type: doc.mimeType,
      length: doc.data.length,
      disposition: `attachment; filename="${doc.fileName}"`,
    });
  }

  @Patch(':id/verify')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  verify(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.documents.verify(id, user, extractIp(req));
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Req() req: Request) {
    return this.documents.remove(id, user, extractIp(req));
  }
}
