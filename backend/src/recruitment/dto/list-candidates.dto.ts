import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { CandidateStage } from '@prisma/client';
import { PageQueryDto } from '../../common/dto/page-query.dto';

export class ListCandidatesDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  jobId?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === '' ? undefined : value)
  @IsEnum(CandidateStage)
  stage?: CandidateStage;
}
