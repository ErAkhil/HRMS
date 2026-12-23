import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { ClaimCategory, ClaimStatus } from '@prisma/client';
import { PageQueryDto } from '../../common/dto/page-query.dto';

export class ClaimsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(['All', ...Object.values(ClaimStatus)])
  status?: ClaimStatus | 'All';

  @IsOptional()
  @IsEnum(ClaimCategory)
  category?: ClaimCategory;
}
