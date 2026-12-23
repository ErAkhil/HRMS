import { TicketCategory, TicketPriority, TicketStatus } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto';

export class RaiseTicketDto {
  @IsEnum(TicketCategory)
  category: TicketCategory;

  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @IsString()
  @MinLength(3)
  @MaxLength(150)
  subject: string;

  @IsString()
  @MinLength(5)
  @MaxLength(5000)
  description: string;
}

export class TicketCommentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  body: string;

  @IsOptional()
  @IsBoolean()
  internal?: boolean;
}

export class TicketStatusDto {
  @IsEnum(TicketStatus)
  status: TicketStatus;
}

export class AssignTicketDto {
  /** null unassigns. */
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MinLength(1)
  assigneeId: string | null;
}

export class MyTicketsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;
}

export class TicketQueueQueryDto extends MyTicketsQueryDto {
  @IsOptional()
  @IsEnum(TicketCategory)
  category?: TicketCategory;

  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  /** An employee id, "me" or "none". */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  assignee?: string;
}

export const UNASSIGNED = 'none';
export const ASSIGNED_TO_ME = 'me';
