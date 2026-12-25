import { Transform } from 'class-transformer';
import { IsDateString, IsEnum, IsOptional, IsString, MinLength, ValidateIf, MaxLength } from 'class-validator';
import { TaskPriority } from '@prisma/client';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateTaskDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  // null clears the due date
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsDateString()
  dueDate?: string | null;

  // null unassigns; only managers and HR may change it
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  assigneeId?: string | null;

  // null takes the task out of its project; only managers and HR may change it
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  projectId?: string | null;
}
