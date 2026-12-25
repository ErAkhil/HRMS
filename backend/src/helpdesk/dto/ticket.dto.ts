import { TicketCategory, TicketPriority, TicketStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class RaiseTicketDto {
  @IsEnum(TicketCategory)
  category: TicketCategory;

  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  subject: string;

  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(5000)
  description: string;
}

export class TicketCommentDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Write a comment' })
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
