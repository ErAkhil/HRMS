import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto';

export class LettersQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  employeeId?: string;
}
