import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsOptional, IsString, Length, Matches, MaxLength, ValidateNested,
} from 'class-validator';
import { ApprovalStepKind, UserRole } from '@prisma/client';

export class ChainStepDto {
  @IsEnum(ApprovalStepKind)
  kind: ApprovalStepKind;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsBoolean()
  autoApprove?: boolean;
}

export class ApprovalChainDto {
  @IsString()
  @Length(1, 60)
  name: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => ChainStepDto)
  steps: ChainStepDto[];
}

export class AssignChainDto {
  /** Omit or null to put the employees back on the default chain. */
  @IsOptional()
  @IsString()
  chainId?: string | null;

  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  employeeIds: string[];
}

export class CreateDelegationDto {
  /** Whose approvals are handed over; defaults to yourself. Only HR can hand over someone else's. */
  @IsOptional()
  @IsString()
  fromUserId?: string;

  @IsString()
  toUserId: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'startDate must be YYYY-MM-DD' })
  startDate: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'endDate must be YYYY-MM-DD' })
  endDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}
