import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AnnouncementsService } from './announcements.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SaveAnnouncementDto } from './dto/announcement.dto';
import { PageQueryDto } from '../common/dto/page-query.dto';
import type { JwtPayload } from '../auth/types/jwt-payload.type';

/** Every plan: company news and policies are part of the basic product. */
@Controller('announcements')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  list(@Query() query: PageQueryDto, @CurrentUser() user: JwtPayload) {
    return this.announcements.list(query, user);
  }

  @Get('pending-acks')
  pendingAcks(@CurrentUser() user: JwtPayload) {
    return this.announcements.pendingAcks(user);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  create(@Body() dto: SaveAnnouncementDto, @CurrentUser() user: JwtPayload) {
    return this.announcements.create(dto, user);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  update(@Param('id') id: string, @Body() dto: SaveAnnouncementDto, @CurrentUser() user: JwtPayload) {
    return this.announcements.update(id, dto, user);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.announcements.remove(id, user);
  }

  @Post(':id/ack')
  acknowledge(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.announcements.acknowledge(id, user);
  }

  @Get(':id/acks')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  acknowledgements(@Param('id') id: string, @Query() query: PageQueryDto, @CurrentUser() user: JwtPayload) {
    return this.announcements.acknowledgements(id, query, user);
  }
}
