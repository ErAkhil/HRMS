import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class IssueLetterDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  employeeId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  templateId!: string;
}
