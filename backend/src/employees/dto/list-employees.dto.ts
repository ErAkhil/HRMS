import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto';

export const EMPLOYEE_SORTS = ['name', 'newest'] as const;

export class ListEmployeesDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  departmentId?: string;

  @IsOptional()
  @IsIn(EMPLOYEE_SORTS)
  sort?: (typeof EMPLOYEE_SORTS)[number];
}
