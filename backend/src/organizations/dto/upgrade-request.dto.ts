import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Plan } from '@prisma/client';

export class UpgradeRequestDto {
  @IsIn(['BASIC', 'PRO', 'PRO_PLUS', 'PRO_MAX'])
  plan: Plan;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
