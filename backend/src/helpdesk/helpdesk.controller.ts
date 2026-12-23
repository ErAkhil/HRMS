import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { MinPlan, PlanGuard } from '../plan/plan.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { HelpdeskService } from './helpdesk.service';
import { AssignTicketDto, MyTicketsQueryDto, RaiseTicketDto, TicketCommentDto, TicketQueueQueryDto, TicketStatusDto } from './dto/ticket.dto';

@Controller('helpdesk')
@UseGuards(JwtAuthGuard, RolesGuard, PlanGuard)
@MinPlan('PRO')
export class HelpdeskController {
  constructor(private readonly helpdesk: HelpdeskService) {}

  @Post('tickets')
  raise(@Body() dto: RaiseTicketDto, @CurrentUser() user: JwtPayload) {
    return this.helpdesk.raise(dto, user);
  }

  @Get('tickets/mine')
  mine(@Query() query: MyTicketsQueryDto, @CurrentUser() user: JwtPayload) {
    return this.helpdesk.mine(query, user);
  }

  @Get('tickets')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  queue(@Query() query: TicketQueueQueryDto, @CurrentUser() user: JwtPayload) {
    return this.helpdesk.queue(query, user);
  }

  @Get('assignees')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  assignees(@CurrentUser() user: JwtPayload) {
    return this.helpdesk.assignees(user);
  }

  @Get('tickets/:id')
  get(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.helpdesk.get(id, user);
  }

  @Post('tickets/:id/comments')
  comment(@Param('id') id: string, @Body() dto: TicketCommentDto, @CurrentUser() user: JwtPayload) {
    return this.helpdesk.comment(id, dto, user);
  }

  @Patch('tickets/:id/status')
  setStatus(@Param('id') id: string, @Body() dto: TicketStatusDto, @CurrentUser() user: JwtPayload) {
    return this.helpdesk.setStatus(id, dto, user);
  }

  @Patch('tickets/:id/assignee')
  @Roles('SUPER_ADMIN', 'HR_ADMIN')
  assign(@Param('id') id: string, @Body() dto: AssignTicketDto, @CurrentUser() user: JwtPayload) {
    return this.helpdesk.assign(id, dto, user);
  }
}
