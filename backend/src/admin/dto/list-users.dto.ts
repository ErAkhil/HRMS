import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
import { UserRole } from '@prisma/client';
import { PageQueryDto } from '../../common/dto/page-query.dto';

export class ListUsersDto extends PageQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === '' ? undefined : value)
  @IsEnum(UserRole)
  role?: UserRole;
}
