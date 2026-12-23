import { PartialType } from '@nestjs/swagger';
import { IsBoolean, ValidateIf } from 'class-validator';
import { CreateJobDto } from './create-job.dto';

// skipNullProperties: false rejects null for required columns, which would otherwise reach the database.
export class UpdateJobDto extends PartialType(CreateJobDto, { skipNullProperties: false }) {
  @ValidateIf((_dto, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
