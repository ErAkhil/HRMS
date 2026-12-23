import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsString, MaxLength, ValidateIf } from 'class-validator';

export const MAX_BULK_MANAGER = 200;

export class AssignManagerDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_BULK_MANAGER)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  employeeIds: string[];

  /** Required, but null removes the manager from everyone listed. */
  @ValidateIf((dto: AssignManagerDto) => dto.managerId !== null)
  @IsString()
  @MaxLength(64)
  managerId: string | null;
}
